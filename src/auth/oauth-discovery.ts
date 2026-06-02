import type { Request, Response } from "express";

/**
 * OAuth 2.1 Discovery configuration.
 * These values tell MCP clients where to authenticate.
 */
export interface OAuthDiscoveryConfig {
  /** The canonical URL of this MCP server (resource server). */
  resourceServerUrl?: string;
  /** The OAuth 2.1 authorization server issuer URL. */
  issuer?: string;
  /** Authorization endpoint URL. */
  authorizationEndpoint?: string;
  /** Token endpoint URL. */
  tokenEndpoint?: string;
  /** Dynamic client registration endpoint URL (RFC 7591). */
  registrationEndpoint?: string;
  /** Scopes supported by this resource server. */
  scopesSupported?: string[];
}

/**
 * Implements the OAuth 2.1 discovery endpoints required by the MCP spec:
 *
 * 1. GET /.well-known/oauth-protected-resource (RFC 9728)
 *    → Tells clients which authorization server to use
 *
 * 2. Proper 401 responses with WWW-Authenticate header
 *    → Triggers the OAuth flow in spec-compliant clients
 */
export class OAuthDiscovery {
  private config: OAuthDiscoveryConfig;

  constructor(config?: Partial<OAuthDiscoveryConfig>) {
    this.config = {
      resourceServerUrl:
        config?.resourceServerUrl ?? process.env.MCP_RESOURCE_SERVER_URL,
      issuer:
        config?.issuer ?? process.env.MCP_OAUTH_ISSUER,
      authorizationEndpoint:
        config?.authorizationEndpoint ??
        process.env.MCP_OAUTH_AUTHORIZATION_ENDPOINT,
      tokenEndpoint:
        config?.tokenEndpoint ?? process.env.MCP_OAUTH_TOKEN_ENDPOINT,
      registrationEndpoint:
        config?.registrationEndpoint ??
        process.env.MCP_OAUTH_REGISTRATION_ENDPOINT,
      scopesSupported: config?.scopesSupported ?? [
        "openid",
        "profile",
        "email",
      ],
    };
  }

  /**
   * Handler for GET /.well-known/oauth-protected-resource
   * Returns Protected Resource Metadata (RFC 9728).
   */
  public protectedResourceMetadata() {
    return (_req: Request, res: Response) => {
      const metadata: Record<string, unknown> = {
        bearer_methods_supported: ["header"],
      };

      if (this.config.resourceServerUrl) {
        metadata.resource = this.config.resourceServerUrl;
      }
      if (this.config.issuer) {
        metadata.authorization_servers = [this.config.issuer];
      }
      if (this.config.scopesSupported) {
        metadata.scopes_supported = this.config.scopesSupported;
      }

      res.json(metadata);
    };
  }

  /**
   * Returns the WWW-Authenticate header value for 401 responses.
   * MCP clients parse this to discover the resource metadata URL.
   */
  public getWwwAuthenticateHeader(): string {
    if (!this.config.resourceServerUrl) {
      return "Bearer";
    }
    const metadataUrl = `${this.config.resourceServerUrl}/.well-known/oauth-protected-resource`;
    return `Bearer resource_metadata="${metadataUrl}"`;
  }
}
