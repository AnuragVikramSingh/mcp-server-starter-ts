import type { Request, Response, NextFunction } from "express";
import { Logger } from "../logger.js";
import { JwtValidator } from "./jwt.validator.js";
import { OAuthDiscovery } from "./oauth-discovery.js";
import type { AuthConfig, AuthValidator } from "./types.js";

/**
 * Express middleware that authenticates incoming MCP requests.
 *
 * Supports:
 * - JWT (HS256 or RS256 via JWKS) — production-grade, works with OAuth2 providers
 * - Custom validator — bring your own auth logic
 *
 * OAuth 2.1 compliant:
 * - Returns WWW-Authenticate header on 401 (RFC 9728)
 * - Enables MCP clients to auto-discover the authorization server
 *
 * Configuration via environment variables:
 * - MCP_AUTH_ENABLED=true|false (override auto-detection)
 * - MCP_JWT_SECRET=secret (enables JWT/HS256 strategy)
 * - MCP_JWKS_URL=https://... (enables JWT/RS256 strategy)
 */
export class AuthMiddleware {
  private validator: AuthValidator;
  private logger: Logger;
  private enabled: boolean;
  private excludePaths: Set<string>;
  private oauthDiscovery: OAuthDiscovery;

  constructor(config?: AuthConfig) {
    this.logger = new Logger("AuthMiddleware");
    this.excludePaths = new Set(
      config?.excludePaths ?? [
        "/health",
        "/ready",
        "/.well-known/oauth-protected-resource",
      ]
    );
    this.enabled = config?.enabled ?? this.detectEnabled();
    this.validator = this.createValidator(config);
    this.oauthDiscovery = new OAuthDiscovery();

    if (this.enabled) {
      this.logger.info("Authentication enabled (strategy: jwt)");
    } else {
      this.logger.warn(
        "Authentication is DISABLED. Set MCP_JWT_SECRET or MCP_JWKS_URL to enable."
      );
    }
  }

  /**
   * Returns the Express middleware function.
   */
  public middleware() {
    return async (req: Request, res: Response, next: NextFunction) => {
      // Skip auth for excluded paths
      if (this.excludePaths.has(req.path)) {
        next();
        return;
      }

      // Skip if auth is disabled
      if (!this.enabled) {
        next();
        return;
      }

      const authHeader = req.headers.authorization;

      if (!authHeader) {
        this.logger.debug("Request rejected: no Authorization header");
        res
          .status(401)
          .setHeader(
            "WWW-Authenticate",
            this.oauthDiscovery.getWwwAuthenticateHeader()
          )
          .json({
            jsonrpc: "2.0",
            error: {
              code: -32001,
              message:
                "Authentication required. Provide an Authorization: Bearer <token> header.",
            },
            id: null,
          });
        return;
      }

      const result = await this.validator.validate(authHeader);

      if (!result.authenticated) {
        this.logger.warn(`Auth rejected: ${result.reason}`);
        res
          .status(401)
          .setHeader(
            "WWW-Authenticate",
            this.oauthDiscovery.getWwwAuthenticateHeader()
          )
          .json({
            jsonrpc: "2.0",
            error: {
              code: -32001,
              message: result.reason ?? "Authentication failed",
            },
            id: null,
          });
        return;
      }

      // Attach client info to request for downstream use
      (req as AuthenticatedRequest).clientId = result.clientId;
      this.logger.debug(`Authenticated: ${result.clientId}`);
      next();
    };
  }

  private createValidator(config?: AuthConfig): AuthValidator {
    if (!this.enabled) {
      return { validate: async () => ({ authenticated: true }) };
    }

    if (config?.strategy === "custom") {
      if (!config.customValidator) {
        throw new Error(
          "AuthMiddleware: custom strategy requires a customValidator instance"
        );
      }
      return config.customValidator;
    }

    return new JwtValidator();
  }

  private detectEnabled(): boolean {
    const explicit = process.env.MCP_AUTH_ENABLED;
    if (explicit !== undefined) {
      return explicit === "true";
    }
    return !!(process.env.MCP_JWT_SECRET || process.env.MCP_JWKS_URL);
  }
}

/**
 * Extended Request type with authentication info.
 */
export interface AuthenticatedRequest extends Request {
  clientId?: string;
}
