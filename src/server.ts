import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { ServerConfig } from "./config.js";
import { Logger } from "./logger.js";
import {
  ToolRegistry,
  ResourceRegistry,
  PromptRegistry,
} from "./registries/index.js";

export class MCPServerApp {
  private config: ServerConfig;
  private logger: Logger;
  private transports: Record<string, StreamableHTTPServerTransport> = {};

  constructor(config?: ServerConfig) {
    this.config = config ?? new ServerConfig();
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

    app.listen(port, () => {
      this.logger.info(
        `${this.config.name} v${this.config.version} running on http://localhost:${port}/mcp`
      );
    });
  }

  private registerShutdownHandlers(): void {
    const shutdown = async () => {
      this.logger.info("Shutting down gracefully...");
      for (const sessionId of Object.keys(this.transports)) {
        await this.transports[sessionId].close();
        delete this.transports[sessionId];
      }
      process.exit(0);
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  }
}
