import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { json } from "express";
import type { Server } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { ServerConfig } from "./config.js";
import { Logger } from "./logger.js";
import { AuthMiddleware } from "./auth/index.js";
import { OAuthDiscovery } from "./auth/oauth-discovery.js";
import type { AuthConfig } from "./auth/index.js";
import {
  ToolRegistry,
  ResourceRegistry,
  PromptRegistry,
} from "./registries/index.js";

export class MCPServerApp {
  private config: ServerConfig;
  private logger: Logger;
  private transports: Record<string, StreamableHTTPServerTransport> = {};
  private authConfig?: AuthConfig;
  private httpServer?: Server;
  private startedAt: number = Date.now();

  constructor(config?: ServerConfig, authConfig?: AuthConfig) {
    this.config = config ?? new ServerConfig();
    this.authConfig = authConfig;
    this.logger = new Logger("MCPServerApp");
  }

  private createServer(): McpServer {
    const server = new McpServer({
      name: this.config.name,
      version: this.config.version,
    });

    const toolRegistry = new ToolRegistry(server);
    const resourceRegistry = new ResourceRegistry(server, this.config);
    const promptRegistry = new PromptRegistry(server);

    toolRegistry.register();
    resourceRegistry.register();
    promptRegistry.register();

    return server;
  }

  public async start(): Promise<void> {
    const app = createMcpExpressApp();
    const port = this.config.port;

    // Request body size limit
    app.use(json({ limit: "1mb" }));

    // CORS
    app.use(this.corsMiddleware());

    // Request ID middleware — adds X-Request-Id to every response
    app.use(this.requestIdMiddleware());

    // Rate limiting
    app.use(this.rateLimitMiddleware());

    // Health check endpoints (no auth required)
    app.get("/health", this.healthHandler());
    app.get("/ready", this.readyHandler());

    // Apply authentication middleware
    const auth = new AuthMiddleware(this.authConfig);
    app.use(auth.middleware());

    // OAuth 2.1 Protected Resource Metadata (RFC 9728)
    const oauthDiscovery = new OAuthDiscovery();
    app.get(
      "/.well-known/oauth-protected-resource",
      oauthDiscovery.protectedResourceMetadata()
    );

    app.post("/mcp", async (req: Request, res: Response) => {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;

      try {
        if (sessionId && this.transports[sessionId]) {
          await this.transports[sessionId].handleRequest(req, res, req.body);
          return;
        }

        if (!sessionId && isInitializeRequest(req.body)) {
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (id) => {
              this.transports[id] = transport;
            },
          });

          transport.onclose = () => {
            const sid = transport.sessionId;
            if (sid && this.transports[sid]) {
              delete this.transports[sid];
            }
          };

          const server = this.createServer();
          await server.connect(transport);
          await transport.handleRequest(req, res, req.body);
          return;
        }

        res.status(400).json({
          jsonrpc: "2.0",
          error: { code: -32000, message: "Invalid or missing session ID" },
          id: null,
        });
      } catch (error) {
        this.logger.error("Error handling POST request", error);
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: "2.0",
            error: { code: -32603, message: "Internal server error" },
            id: null,
          });
        }
      }
    });

    app.get("/mcp", async (req: Request, res: Response) => {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      if (!sessionId || !this.transports[sessionId]) {
        res.status(400).send("Invalid or missing session ID");
        return;
      }
      await this.transports[sessionId].handleRequest(req, res);
    });

    app.delete("/mcp", async (req: Request, res: Response) => {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      if (!sessionId || !this.transports[sessionId]) {
        res.status(400).send("Invalid or missing session ID");
        return;
      }
      await this.transports[sessionId].handleRequest(req, res);
    });

    this.registerShutdownHandlers();

    this.httpServer = app.listen(port, () => {
      this.startedAt = Date.now();
      this.logger.info(
        `${this.config.name} v${this.config.version} running on http://localhost:${port}/mcp`
      );
    });
  }

  // ─── Middleware ──────────────────────────────────────────────────────

  /**
   * Adds a unique X-Request-Id header to every response for tracing.
   */
  private requestIdMiddleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const requestId =
        (req.headers["x-request-id"] as string) ?? randomUUID();
      res.setHeader("X-Request-Id", requestId);
      next();
    };
  }

  /**
   * CORS middleware - sets cross-origin headers and handles preflight requests.
   */
  private corsMiddleware() {
    const allowedOrigin = process.env.CORS_ORIGIN ?? "*";

    return (req: Request, res: Response, next: NextFunction) => {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, DELETE, OPTIONS"
      );
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, Mcp-Session-Id, X-Request-Id"
      );

      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }

      next();
    };
  }

  /**
   * Simple in-memory rate limiter.
   * Limits each IP to a configurable number of requests per window.
   */
  private rateLimitMiddleware() {
    let windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? "60000", 10);
    if (isNaN(windowMs) || windowMs <= 0) {
      this.logger.warn(
        `Invalid RATE_LIMIT_WINDOW_MS value '${process.env.RATE_LIMIT_WINDOW_MS}', using default 60000`
      );
      windowMs = 60000;
    }

    let maxRequests = parseInt(process.env.RATE_LIMIT_MAX ?? "100", 10);
    if (isNaN(maxRequests) || maxRequests <= 0) {
      this.logger.warn(
        `Invalid RATE_LIMIT_MAX value '${process.env.RATE_LIMIT_MAX}', using default 100`
      );
      maxRequests = 100;
    }
    const hits = new Map<string, { count: number; resetAt: number }>();

    // Periodic cleanup of expired entries to prevent memory leaks
    const cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const [key, entry] of hits) {
        if (now > entry.resetAt) {
          hits.delete(key);
        }
      }
    }, windowMs);
    cleanupInterval.unref();

    return (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip ?? req.socket.remoteAddress ?? "unknown";
      const now = Date.now();
      const entry = hits.get(ip);

      if (!entry || now > entry.resetAt) {
        hits.set(ip, { count: 1, resetAt: now + windowMs });
        next();
        return;
      }

      entry.count++;

      if (entry.count > maxRequests) {
        res.status(429).json({
          jsonrpc: "2.0",
          error: {
            code: -32001,
            message: "Too many requests. Please try again later.",
          },
          id: null,
        });
        return;
      }

      next();
    };
  }

  // ─── Health Checks ───────────────────────────────────────────────────

  /**
   * Liveness probe — is the process alive?
   */
  private healthHandler() {
    return (_req: Request, res: Response) => {
      res.json({
        status: "ok",
        uptime: Math.floor((Date.now() - this.startedAt) / 1000),
        timestamp: new Date().toISOString(),
      });
    };
  }

  /**
   * Readiness probe — is the server ready to accept traffic?
   */
  private readyHandler() {
    return (_req: Request, res: Response) => {
      const activeSessions = Object.keys(this.transports).length;
      res.json({
        status: "ready",
        activeSessions,
        timestamp: new Date().toISOString(),
      });
    };
  }

  // ─── Shutdown ────────────────────────────────────────────────────────

  private registerShutdownHandlers(): void {
    let shuttingDown = false;
    const shutdownTimeout = parseInt(
      process.env.SHUTDOWN_TIMEOUT_MS ?? "10000",
      10
    );

    const shutdown = async () => {
      if (shuttingDown) return;
      shuttingDown = true;

      this.logger.info("Shutting down gracefully...");

      // Stop accepting new connections
      if (this.httpServer) {
        this.httpServer.close();
      }

      // Close all active transport sessions
      const closePromises = Object.keys(this.transports).map(
        async (sessionId) => {
          try {
            await this.transports[sessionId].close();
          } catch {
            // Ignore errors during shutdown
          }
          delete this.transports[sessionId];
        }
      );

      // Wait for sessions to close, but not forever
      await Promise.race([
        Promise.all(closePromises),
        new Promise((resolve) => setTimeout(resolve, shutdownTimeout)),
      ]);

      this.logger.info("Shutdown complete");
      process.exit(0);
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}
