import { createHmac, timingSafeEqual } from "node:crypto";
import type { AuthValidator, AuthResult } from "./types.js";
import { Logger } from "../logger.js";

/**
 * Validates requests using JWT tokens.
 *
 * Supports:
 * - HMAC-based JWTs (HS256) via MCP_JWT_SECRET env var
 * - JWKS-based validation via MCP_JWKS_URL env var (fetches public keys)
 *
 * For production with OAuth2/OIDC providers (Auth0, Okta, Keycloak, etc.),
 * use MCP_JWKS_URL pointing to the provider's /.well-known/jwks.json endpoint.
 */
export class JwtValidator implements AuthValidator {
  private logger = new Logger("JwtValidator");
  private secret?: string;
  private jwksUrl?: string;
  private jwksCache?: { keys: JWK[]; fetchedAt: number };
  private jwksCacheTtl = 300_000; // 5 minutes
  private expectedIssuer?: string;
  private expectedAudience?: string;

  constructor(options?: {
    secret?: string;
    jwksUrl?: string;
    issuer?: string;
    audience?: string;
  }) {
    this.secret = options?.secret ?? process.env.MCP_JWT_SECRET;
    this.jwksUrl = options?.jwksUrl ?? process.env.MCP_JWKS_URL;
    this.expectedIssuer = options?.issuer ?? process.env.MCP_OAUTH_ISSUER;
    this.expectedAudience =
      options?.audience ?? process.env.MCP_RESOURCE_SERVER_URL;

    if (!this.secret && !this.jwksUrl) {
      throw new Error(
        "JwtValidator: No secret or JWKS URL configured. " +
          "Set MCP_JWT_SECRET or MCP_JWKS_URL env var."
      );
    }

    if (!this.expectedIssuer) {
      this.logger.warn("MCP_OAUTH_ISSUER not set - issuer validation disabled");
    }
    if (!this.expectedAudience) {
      this.logger.warn("MCP_RESOURCE_SERVER_URL not set - audience validation disabled");
    }
  }

  public async validate(authHeader: string): Promise<AuthResult> {
    const token = this.extractToken(authHeader);

    if (!token) {
      return {
        authenticated: false,
        reason: "Missing or malformed Bearer token",
      };
    }

    try {
      const payload = await this.verifyToken(token);

      return {
        authenticated: true,
        clientId: payload.sub ?? payload.client_id ?? "unknown",
      };
    } catch (error) {
      return {
        authenticated: false,
        reason:
          error instanceof Error ? error.message : "Token validation failed",
      };
    }
  }

  private async verifyToken(token: string): Promise<JwtPayload> {
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new Error("Invalid JWT format");
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    const header = JSON.parse(this.base64UrlDecode(headerB64)) as JwtHeader;
    const payload = JSON.parse(this.base64UrlDecode(payloadB64)) as JwtPayload;

    // Check expiration
    if (payload.exp && Date.now() / 1000 > payload.exp) {
      throw new Error("Token expired");
    }

    // Check not-before
    if (payload.nbf && Date.now() / 1000 < payload.nbf) {
      throw new Error("Token not yet valid");
    }

    // Verify signature
    if (this.secret && header.alg === "HS256") {
      this.verifyHmac(headerB64, payloadB64, signatureB64);
    } else if (this.jwksUrl) {
      await this.verifyWithJwks(header, headerB64, payloadB64, signatureB64);
    } else {
      throw new Error(`Unsupported algorithm: ${header.alg}`);
    }

    // Validate issuer
    if (this.expectedIssuer && payload.iss !== this.expectedIssuer) {
      throw new Error("Invalid issuer");
    }

    // Validate audience
    if (this.expectedAudience) {
      const audiences = Array.isArray(payload.aud)
        ? payload.aud
        : [payload.aud];
      if (!audiences.includes(this.expectedAudience)) {
        throw new Error("Invalid audience");
      }
    }

    return payload;
  }

  private verifyHmac(
    headerB64: string,
    payloadB64: string,
    signatureB64: string
  ): void {
    const data = `${headerB64}.${payloadB64}`;
    const expectedSig = createHmac("sha256", this.secret!)
      .update(data)
      .digest();
    const actualSig = Buffer.from(this.base64UrlToBase64(signatureB64), "base64");

    if (
      expectedSig.length !== actualSig.length ||
      !timingSafeEqual(expectedSig, actualSig)
    ) {
      throw new Error("Invalid signature");
    }
  }

  private async verifyWithJwks(
    header: JwtHeader,
    headerB64: string,
    payloadB64: string,
    signatureB64: string
  ): Promise<void> {
    const keys = await this.fetchJwks();
    const key = keys.find((k) => k.kid === header.kid);

    if (!key) {
      throw new Error(`No matching key found for kid: ${header.kid}`);
    }

    // Import the JWK and verify using Web Crypto API
    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      key,
      { name: "RSASSA-PKCS1-v1_5", hash: this.getHashAlgorithm(header.alg) },
      false,
      ["verify"]
    );

    const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = Buffer.from(
      this.base64UrlToBase64(signatureB64),
      "base64"
    );

    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signature,
      data
    );

    if (!valid) {
      throw new Error("Invalid signature");
    }
  }

  private getHashAlgorithm(alg: string): string {
    const algMap: Record<string, string> = {
      RS256: "SHA-256",
      RS384: "SHA-384",
      RS512: "SHA-512",
    };
    const hash = algMap[alg];
    if (!hash) {
      throw new Error(`Unsupported JWKS algorithm: ${alg}`);
    }
    return hash;
  }

  private async fetchJwks(): Promise<JWK[]> {
    if (
      this.jwksCache &&
      Date.now() - this.jwksCache.fetchedAt < this.jwksCacheTtl
    ) {
      return this.jwksCache.keys;
    }

    const response = await fetch(this.jwksUrl!);
    if (!response.ok) {
      throw new Error(`Failed to fetch JWKS: ${response.status}`);
    }

    const data = (await response.json()) as { keys: JWK[] };
    this.jwksCache = { keys: data.keys, fetchedAt: Date.now() };
    return data.keys;
  }

  private extractToken(header: string): string | null {
    const match = header.match(/^Bearer\s+(.+)$/i);
    return match?.[1] ?? null;
  }

  private base64UrlDecode(str: string): string {
    return Buffer.from(this.base64UrlToBase64(str), "base64").toString("utf-8");
  }

  private base64UrlToBase64(str: string): string {
    let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const padding = 4 - (base64.length % 4);
    if (padding !== 4) {
      base64 += "=".repeat(padding);
    }
    return base64;
  }
}

interface JwtHeader {
  alg: string;
  typ?: string;
  kid?: string;
}

interface JwtPayload {
  sub?: string;
  client_id?: string;
  exp?: number;
  nbf?: number;
  iat?: number;
  iss?: string;
  aud?: string | string[];
  [key: string]: unknown;
}

interface JWK {
  kid?: string;
  kty: string;
  n?: string;
  e?: string;
  [key: string]: unknown;
}
