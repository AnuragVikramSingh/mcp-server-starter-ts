/**
 * Result of an authentication attempt.
 */
export interface AuthResult {
  /** Whether the request is authenticated. */
  authenticated: boolean;
  /** Optional client/user identifier extracted from the token. */
  clientId?: string;
  /** Reason for rejection (only when authenticated is false). */
  reason?: string;
}

/**
 * Interface for authentication validators.
 * Implement this to add custom auth strategies.
 */
export interface AuthValidator {
  /** Validate the Authorization header value and return the result. */
  validate(authHeader: string): Promise<AuthResult>;
}

/**
 * Authentication configuration.
 */
export interface AuthConfig {
  /** Enable or disable authentication. Default: auto-detected from env vars. */
  enabled?: boolean;
  /**
   * Auth strategy to use.
   * - "jwt": JWT validation via MCP_JWT_SECRET or MCP_JWKS_URL env var (default)
   * - "custom": Provide your own AuthValidator instance
   */
  strategy?: "jwt" | "custom";
  /** Custom validator instance (required when strategy is "custom"). */
  customValidator?: AuthValidator;
  /** Paths to exclude from authentication (e.g., health checks). */
  excludePaths?: string[];
}
