# mcp-server-starter-ts

An enterprise-ready starter for building [Model Context Protocol (MCP)](https://modelcontextprotocol.io) servers in TypeScript with Streamable HTTP transport, OAuth 2.1 authentication, and a clean class-based architecture.

Build custom tools, resources, and prompts that any MCP-compatible AI client can discover and use — no per-client integration needed.

## Features

- ✅ **Class-Based Architecture** — Abstract base classes with registry pattern
- ✅ **TypeScript 6** — Full type safety with Zod 4 schema validation
- ✅ **Node.js 22+ LTS** — Targeting latest LTS with ES2024 features
- ✅ **All 3 MCP Primitives** — Tools, Resources, and Prompts with examples
- ✅ **Streamable HTTP Transport** — Network-ready, supports multiple clients, deployable as a service
- ✅ **OAuth 2.1 Authentication** — Keycloak integration, JWT validation, RFC 9728 discovery
- ✅ **Docker Compose** — One command to run MCP server + Keycloak (auth server)
- ✅ **Structured Logger** — Level filtering, JSON output, color coding, file rotation
- ✅ **Health Checks** — `/health` and `/ready` endpoints for Docker/K8s probes
- ✅ **Rate Limiting** — Per-IP request throttling, configurable via env vars
- ✅ **Request Tracing** — `X-Request-Id` header on every response
- ✅ **Graceful Shutdown** — Waits for in-flight requests before exiting
- ✅ **Modular Architecture** — One class per capability, easy to extend
- ✅ **Dev Mode** — Hot-reload with `tsx watch` during development
- ✅ **MCP Inspector** — Built-in script to test with the official inspector

## Quick Start

### Option 1: Docker Compose (Recommended — includes auth)

```bash
git clone https://github.com/AnuragVikramSingh/mcp-server-starter-ts.git
cd mcp-server-starter-ts

# Start everything (Keycloak + MCP server)
docker compose up --build
```

This starts:
- **Keycloak** (auth server) at `http://localhost:8080` (admin/admin)
- **MCP Server** at `http://localhost:3000/mcp` (auth-protected)

A one-shot init container auto-provisions the Keycloak realm, client, and test user.

**Default test credentials:** `mcpuser` / `mcppass`

### Option 2: Local Development (no auth)

```bash
git clone https://github.com/AnuragVikramSingh/mcp-server-starter-ts.git
cd mcp-server-starter-ts

npm install
npm run build
npm start
```

Without auth env vars, the server runs with authentication disabled.

## Authentication

The server supports two auth modes, controlled by environment variables:

### Mode 1: No Auth (default for local dev)

```bash
npm run dev
```

No env vars set → all requests pass through.

### Mode 2: OAuth 2.1 with Keycloak (production)

```bash
docker compose up --build
```

Full OAuth 2.1 flow:
1. Client hits `/mcp` → gets `401` with `WWW-Authenticate` header
2. Client fetches `/.well-known/oauth-protected-resource` → discovers Keycloak
3. Client registers dynamically with Keycloak (RFC 7591)
4. Client opens browser → user logs in with `mcpuser` / `mcppass`
5. Client receives JWT → sends it with every request
6. Server validates JWT via Keycloak's JWKS endpoint

**Test it manually:**

```bash
# Get a token from Keycloak
TOKEN=$(curl -s -X POST http://localhost:8080/realms/mcp/protocol/openid-connect/token \
  -d 'grant_type=password' \
  -d 'client_id=mcp-client' \
  -d 'client_secret=mcp-client-secret' \
  -d 'username=mcpuser' \
  -d 'password=mcppass' | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# Call the MCP server
curl -X POST http://localhost:3000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}},"id":1}'
```

### Auth Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `MCP_AUTH_ENABLED` | Force enable/disable auth | `true` or `false` |
| `MCP_JWT_SECRET` | HMAC secret for HS256 JWTs | `my-secret` |
| `MCP_JWKS_URL` | JWKS endpoint for RS256 JWTs | `http://localhost:8080/realms/mcp/protocol/openid-connect/certs` |
| `MCP_OAUTH_ISSUER` | OAuth issuer URL | `http://localhost:8080/realms/mcp` |
| `MCP_RESOURCE_SERVER_URL` | This server's canonical URL | `http://localhost:3000` |

## Development

```bash
# Watch mode with hot-reload
npm run dev

# Type checking
npm run typecheck

# Lint
npm run lint

# Lint with auto-fix
npm run lint:fix

# Format code with Prettier
npm run format

# Check formatting without writing
npm run format:check

# Test with MCP Inspector
npm run inspector
```

## Logger

The built-in logger supports level filtering, JSON output, colors, and file rotation.

| Env Var | Values | Default |
|---------|--------|---------|
| `LOG_LEVEL` | `debug`, `info`, `warn`, `error`, `silent` | `info` |
| `LOG_FORMAT` | `text`, `json` | `text` |
| `LOG_FILE` | File path for log output | none |

```bash
# Production: JSON logs, warnings only, write to file
LOG_LEVEL=warn LOG_FORMAT=json LOG_FILE=./logs/mcp.log npm start

# Development: verbose with colors
LOG_LEVEL=debug npm run dev
```

## Project Structure

```
├── .env.example                    # All available env vars documented
├── docker-compose.yml              # Keycloak + MCP server
├── Dockerfile                      # Multi-stage build
├── scripts/
│   ├── setup-keycloak.sh          # Manual Keycloak setup (alternative to Docker)
│   └── keycloak-init.sh           # Auto-provisioning (used by Docker Compose)
└── src/
    ├── index.ts                    # Entry point
    ├── server.ts                   # MCPServerApp — HTTP transport, rate limit, health checks
    ├── config.ts                   # Server configuration
    ├── logger.ts                   # Structured logger (levels, JSON, colors, file rotation)
    ├── auth/
    │   ├── auth-middleware.ts     # Express auth middleware (OAuth 2.1 compliant)
    │   ├── oauth-discovery.ts     # RFC 9728 discovery endpoints
    │   ├── jwt.validator.ts       # JWT validation (HS256 + RS256/JWKS)
    │   ├── types.ts               # Auth interfaces
    │   └── index.ts
    ├── common/
    │   ├── base-registry.ts       # BaseCapability + BaseRegistry<T>
    │   ├── base-types.ts          # BaseTool, BaseResource, BasePrompt
    │   ├── tool-response.ts       # ToolResponse helper
    │   └── index.ts
    ├── registries/
    │   ├── tool.registry.ts
    │   ├── resource.registry.ts
    │   ├── prompt.registry.ts
    │   └── index.ts
    ├── tools/
    │   ├── hello-world.tool.ts
    │   ├── calculator.tool.ts
    │   └── fetch-json.tool.ts
    ├── resources/
    │   ├── server-info.resource.ts
    │   └── environment.resource.ts
    └── prompts/
        ├── code-review.prompt.ts
        └── summarize.prompt.ts
```

## Adding Your Own Tools

1. Create a new file `src/tools/my-awesome.tool.ts`:

```typescript
import { z } from "zod";
import { BaseTool } from "../common/index.js";
import { ToolResponse } from "../common/index.js";

export class MyAwesomeTool extends BaseTool {
  public register(): void {
    this.server.tool(
      "my_awesome_tool",
      "Description of what it does",
      {
        param1: z.string().describe("What this param is for"),
        param2: z.number().optional().describe("Optional numeric param"),
      },
      async ({ param1, param2 }) => {
        return ToolResponse.success(
          `Processed: ${param1}, ${param2 ?? "N/A"}`
        );
      }
    );
  }
}
```

2. Register it in `src/registries/tool.registry.ts`:

```typescript
import { MyAwesomeTool } from "../tools/my-awesome.tool.js";

// Add to the array in createItems():
protected createItems(): BaseTool[] {
  return [
    new HelloWorldTool(this.server),
    new CalculatorTool(this.server),
    new FetchJsonTool(this.server),
    new MyAwesomeTool(this.server),  // ← add here
  ];
}
```

## Adding Resources

1. Create `src/resources/my-data.resource.ts`:

```typescript
import { BaseResource } from "../common/index.js";

export class MyDataResource extends BaseResource {
  public register(): void {
    this.server.resource("my-data", "myapp://data", async (uri) => {
      return {
        contents: [{
          uri: uri.href,
          mimeType: "application/json",
          text: JSON.stringify({ key: "value" }),
        }],
      };
    });
  }
}
```

2. Add it to `ResourceRegistry` in `src/registries/resource.registry.ts`.

## Adding Prompts

1. Create `src/prompts/my-template.prompt.ts`:

```typescript
import { z } from "zod";
import { BasePrompt } from "../common/index.js";

export class MyTemplatePrompt extends BasePrompt {
  public register(): void {
    this.server.prompt(
      "my-template",
      "Description of the prompt",
      { topic: z.string().describe("The topic") },
      ({ topic }) => ({
        messages: [{
          role: "user" as const,
          content: {
            type: "text" as const,
            text: `Write about ${topic}`,
          },
        }],
      })
    );
  }
}
```

2. Add it to `PromptRegistry` in `src/registries/prompt.registry.ts`.

## Connecting to an MCP Client

The server starts on `http://localhost:3000/mcp` by default (configurable via `PORT` env var).

Add the following to your MCP client's configuration:

```json
{
  "mcpServers": {
    "mcp-server-starter-ts": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```

When auth is enabled, spec-compliant MCP clients will:
1. Receive a `401` with a `WWW-Authenticate` header
2. Fetch `/.well-known/oauth-protected-resource` to discover Keycloak
3. Register dynamically and open a browser for login
4. Use the test credentials: `mcpuser` / `mcppass`

No token or auth configuration needed in the client — just the URL.

### MCP Inspector (Testing)

```bash
npm run inspector
```

### cURL (Manual Testing)

```bash
# Without auth (local dev mode)
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}},"id":1}'

# With auth (Docker Compose mode)
TOKEN=$(curl -s -X POST http://localhost:8080/realms/mcp/protocol/openid-connect/token \
  -d 'grant_type=client_credentials' \
  -d 'client_id=mcp-client' \
  -d 'client_secret=mcp-client-secret' | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

curl -X POST http://localhost:3000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}},"id":1}'
```

## API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/mcp` | POST | Yes | MCP protocol messages |
| `/mcp` | GET | Yes | SSE streaming (existing sessions) |
| `/mcp` | DELETE | Yes | Session teardown |
| `/health` | GET | No | Liveness probe (uptime, timestamp) |
| `/ready` | GET | No | Readiness probe (active sessions) |
| `/.well-known/oauth-protected-resource` | GET | No | OAuth 2.1 discovery (RFC 9728) |

## Rate Limiting

The server includes per-IP rate limiting. Configure via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `RATE_LIMIT_MAX` | `100` | Max requests per IP per window |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Time window in milliseconds |

Exceeding the limit returns HTTP 429 with a JSON-RPC error.

## Request Tracing

Every response includes an `X-Request-Id` header. If the client sends one, it's preserved; otherwise a UUID is generated. Use this to correlate logs across services.

## Graceful Shutdown

On `SIGINT` or `SIGTERM`:
1. Stops accepting new connections
2. Closes all active MCP sessions
3. Waits up to `SHUTDOWN_TIMEOUT_MS` (default: 10s) for in-flight requests
4. Force-exits if timeout is reached

## Example Tools Included

| Tool | Description |
|------|-------------|
| `hello_world` | Simple greeting — demonstrates basic I/O |
| `calculate` | Arithmetic operations — demonstrates enums, error handling, and tool annotations |
| `fetch_json` | HTTP fetch — demonstrates async operations with timeout |

## Tech Stack

- **Runtime:** Node.js 22+ (LTS) / 24+
- **Language:** TypeScript 6
- **MCP SDK:** `@modelcontextprotocol/sdk` ^1.29.0
- **Validation:** Zod 4
- **Auth:** OAuth 2.1 / Keycloak / JWT (RS256 + HS256)
- **Linting:** ESLint 10 (flat config) + typescript-eslint
- **Formatting:** Prettier 3
- **Containerization:** Docker + Docker Compose
- **Dev Tools:** tsx (hot-reload), MCP Inspector

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-tool`)
3. Commit your changes (`git commit -m 'Add amazing tool'`)
4. Push to the branch (`git push origin feature/amazing-tool`)
5. Open a Pull Request

## License

MIT — use this however you want.
