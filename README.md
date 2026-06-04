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

## Architecture Diagrams

### High-Level Architecture

```mermaid
graph TB
    subgraph Clients["MCP Clients"]
        C1[Claude Desktop]
        C2[VS Code Extension]
        C3[Custom Client]
    end

    subgraph MCP_Server["MCP Server (Express)"]
        direction TB
        CORS[CORS Middleware]
        RID[Request ID Middleware]
        RL[Rate Limiter]
        AUTH[Auth Middleware]
        
        subgraph Endpoints
            MCP_EP["/mcp (POST/GET/DELETE)"]
            HEALTH["/health"]
            READY["/ready"]
            WELL_KNOWN["/.well-known/oauth-protected-resource"]
        end

        subgraph Transport_Layer["Transport Layer"]
            TRANSPORT[StreamableHTTP Transport]
            SESSIONS[(Session Store)]
        end

        subgraph MCP_Core["MCP Server Core"]
            MCP_SDK[McpServer SDK]
            subgraph Registries
                TR[ToolRegistry]
                RR[ResourceRegistry]
                PR[PromptRegistry]
            end
        end
    end

    subgraph Auth_Server["Keycloak (Auth Server)"]
        KC_REALM[Realm: mcp]
        KC_CLIENT[Client: mcp-client]
        KC_USER[User: mcpuser]
    end

    C1 & C2 & C3 -->|"HTTP/SSE"| CORS
    CORS --> RID --> RL --> AUTH
    AUTH -->|"Protected"| MCP_EP
    AUTH -.->|"Excluded"| HEALTH & READY & WELL_KNOWN
    MCP_EP --> TRANSPORT
    TRANSPORT <--> SESSIONS
    TRANSPORT <--> MCP_SDK
    MCP_SDK --> TR & RR & PR
    AUTH -.->|"Validate JWT"| Auth_Server
```

### MCP Request Lifecycle

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Server as MCP Server (:3000)
    participant Transport as StreamableHTTP Transport
    participant MCP as McpServer (SDK)
    participant Registry as Tool/Resource/Prompt Registry

    Note over Client,Registry: Session Initialization
    Client->>Server: POST /mcp (initialize request)
    Server->>Server: CORS → Request ID → Rate Limit → Auth
    Server->>Transport: Create new transport (sessionId = UUID)
    Transport->>MCP: Connect McpServer instance
    MCP->>Registry: Register tools, resources, prompts
    Transport->>Server: Handle initialize request
    Server-->>Client: 200 OK + Mcp-Session-Id header<br/>(capabilities, server info)

    Note over Client,Registry: Normal Operation
    Client->>Server: POST /mcp + Mcp-Session-Id header<br/>(e.g., tools/call)
    Server->>Transport: Route to existing transport
    Transport->>MCP: Process JSON-RPC message
    MCP->>Registry: Execute tool / read resource / get prompt
    Registry-->>MCP: Result
    MCP-->>Transport: JSON-RPC response
    Transport-->>Server: Response
    Server-->>Client: 200 OK (result)

    Note over Client,Registry: SSE Streaming (Optional)
    Client->>Server: GET /mcp + Mcp-Session-Id header
    Server->>Transport: Open SSE stream
    Transport-->>Client: Server-Sent Events (streaming)

    Note over Client,Registry: Session Teardown
    Client->>Server: DELETE /mcp + Mcp-Session-Id header
    Server->>Transport: Close transport
    Transport->>MCP: Disconnect
    Server-->>Client: 200 OK
```

### OAuth 2.1 Authentication Flow

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Server as MCP Server (:3000)
    participant Keycloak as Keycloak (:8080)

    Note over Client,Keycloak: Step 1 — Discovery (RFC 9728)
    Client->>Server: POST /mcp (no token)
    Server-->>Client: 401 Unauthorized<br/>WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource"

    Client->>Server: GET /.well-known/oauth-protected-resource
    Server-->>Client: {"authorization_servers": ["http://localhost:8080/realms/mcp"], "scopes_supported": [...]}

    Note over Client,Keycloak: Step 2 — Dynamic Client Registration (RFC 7591)
    Client->>Keycloak: POST /realms/mcp/clients-registrations/openid-connect<br/>(register as a new client)
    Keycloak-->>Client: {client_id, client_secret}

    Note over Client,Keycloak: Step 3 — User Authorization
    Client->>Keycloak: GET /realms/mcp/protocol/openid-connect/auth<br/>(redirect user to login)
    Note right of Keycloak: User enters credentials<br/>(mcpuser / mcppass)
    Keycloak-->>Client: Authorization code (via redirect)

    Note over Client,Keycloak: Step 4 — Token Exchange
    Client->>Keycloak: POST /realms/mcp/protocol/openid-connect/token<br/>(exchange code for tokens)
    Keycloak-->>Client: {access_token (JWT), refresh_token, expires_in}

    Note over Client,Keycloak: Step 5 — Authenticated MCP Requests
    Client->>Server: POST /mcp<br/>Authorization: Bearer <JWT>
    Server->>Server: Extract token from header
    Server->>Keycloak: GET /realms/mcp/protocol/openid-connect/certs (JWKS)
    Note right of Server: Keys cached for 5 min
    Server->>Server: Verify signature (RS256)<br/>Check exp, nbf, iss, aud
    Server-->>Client: 200 OK (MCP response)
```

### JWT Validation Pipeline

```mermaid
flowchart TD
    A[Incoming Request] --> B{Auth Enabled?}
    B -->|No| Z[✅ Pass Through]
    B -->|Yes| C{Path Excluded?}
    C -->|"/health, /ready,<br/>/.well-known/*"| Z
    C -->|No| D{Authorization<br/>Header Present?}
    D -->|No| E[❌ 401 + WWW-Authenticate]
    D -->|Yes| F[Extract Bearer Token]
    F --> G{Token Format Valid?<br/>3 parts, base64url}
    G -->|No| H[❌ 401 Malformed Token]
    G -->|Yes| I{Token Expired?<br/>exp < now}
    I -->|Yes| J[❌ 401 Token Expired]
    I -->|No| K{Algorithm?}
    K -->|HS256| L[Verify HMAC<br/>with MCP_JWT_SECRET]
    K -->|RS256/384/512| M[Fetch JWKS<br/>from MCP_JWKS_URL]
    M --> N[Find Key by kid]
    N --> O[Verify RSA Signature<br/>via Web Crypto API]
    L --> P{Signature Valid?}
    O --> P
    P -->|No| Q[❌ 401 Invalid Signature]
    P -->|Yes| R{Issuer Valid?}
    R -->|No| S[❌ 401 Invalid Issuer]
    R -->|Yes| T{Audience Valid?}
    T -->|No| U[❌ 401 Invalid Audience]
    T -->|Yes| V[✅ Authenticated<br/>Attach clientId to request]
```

### Docker Compose Deployment

```mermaid
graph LR
    subgraph Docker_Network["Docker Network"]
        subgraph KC["Keycloak Container"]
            KC_SVC["Keycloak Server<br/>:8080"]
            KC_DB[(H2 Database)]
        end

        subgraph INIT["Init Container (one-shot)"]
            INIT_SVC["keycloak-init.sh<br/>Provisions realm,<br/>client, user"]
        end

        subgraph MCP["MCP Server Container"]
            MCP_SVC["Node.js MCP Server<br/>:3000"]
        end
    end

    INIT -->|"Waits for health,<br/>then configures"| KC_SVC
    MCP_SVC -->|"Validates JWTs<br/>via JWKS"| KC_SVC
    
    EXT[External Clients] -->|":3000"| MCP_SVC
    EXT -->|":8080 (admin)"| KC_SVC
```

### Class Architecture

```mermaid
classDiagram
    class BaseCapability {
        <<abstract>>
        #server: McpServer
        +register()* void
    }

    class BaseRegistry~T~ {
        <<abstract>>
        #items: T[]
        #server: McpServer
        #logger: Logger
        #createItems()* T[]
        +register() void
    }

    class BaseTool {
        <<abstract>>
    }
    class BaseResource {
        <<abstract>>
    }
    class BasePrompt {
        <<abstract>>
    }

    class ToolRegistry {
        #createItems() BaseTool[]
    }
    class ResourceRegistry {
        #createItems() BaseResource[]
    }
    class PromptRegistry {
        #createItems() BasePrompt[]
    }

    class HelloWorldTool {
        +register() void
    }
    class CalculatorTool {
        +register() void
    }
    class FetchJsonTool {
        +register() void
    }

    BaseCapability <|-- BaseTool
    BaseCapability <|-- BaseResource
    BaseCapability <|-- BasePrompt

    BaseRegistry <|-- ToolRegistry
    BaseRegistry <|-- ResourceRegistry
    BaseRegistry <|-- PromptRegistry

    BaseTool <|-- HelloWorldTool
    BaseTool <|-- CalculatorTool
    BaseTool <|-- FetchJsonTool

    ToolRegistry o-- BaseTool : manages
    ResourceRegistry o-- BaseResource : manages
    PromptRegistry o-- BasePrompt : manages
```

---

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
