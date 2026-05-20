# mcp-server-starter-ts

An enterprise-ready starter for building [Model Context Protocol (MCP)](https://modelcontextprotocol.io) servers in TypeScript with Streamable HTTP transport and a clean class-based architecture.

Build custom tools, resources, and prompts that any MCP-compatible AI client can discover and use — no per-client integration needed.

## Features

- ✅ **Class-Based Architecture** — Abstract base classes with registry pattern
- ✅ **TypeScript 6** — Full type safety with Zod 4 schema validation
- ✅ **Node.js 22+ LTS** — Targeting latest LTS with ES2024 features
- ✅ **All 3 MCP Primitives** — Tools, Resources, and Prompts with examples
- ✅ **Streamable HTTP Transport** — Network-ready, supports multiple clients, deployable as a service
- ✅ **Modular Architecture** — One class per capability, easy to extend
- ✅ **Dev Mode** — Hot-reload with `tsx watch` during development
- ✅ **MCP Inspector** — Built-in script to test with the official inspector

## Quick Start

```bash
# Clone the repo
git clone https://github.com/AnuragVikramSingh/mcp-server-starter-ts.git
cd mcp-server-starter-ts

# Install dependencies
npm install

# Build
npm run build

# Run
npm start
```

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

## Project Structure

```
src/
├── index.ts                        # Entry point (reads version from package.json)
├── server.ts                       # MCPServerApp class — Streamable HTTP transport
├── config.ts                       # Server configuration
├── logger.ts                       # Stderr logger utility
├── common/
│   ├── base-registry.ts           # BaseCapability + BaseRegistry abstract classes
│   ├── base-types.ts              # BaseTool, BaseResource, BasePrompt classes
│   ├── tool-response.ts           # ToolResponse helper for consistent responses
│   └── index.ts                    # Barrel export
├── registries/
│   ├── tool.registry.ts           # ToolRegistry
│   ├── resource.registry.ts      # ResourceRegistry
│   ├── prompt.registry.ts        # PromptRegistry
│   └── index.ts                    # Barrel export
├── tools/
│   ├── hello-world.tool.ts        # Example: simple I/O
│   ├── calculator.tool.ts         # Example: enums + error handling
│   └── fetch-json.tool.ts         # Example: async HTTP with timeout
├── resources/
│   ├── server-info.resource.ts    # Example: server metadata (reads from config)
│   └── environment.resource.ts    # Example: resource template with URI patterns
└── prompts/
    ├── code-review.prompt.ts      # Example: code review template
    └── summarize.prompt.ts        # Example: summarization template
```

## Adding Your Own Tools

1. Create a new file `src/tools/my-awesome.tool.ts`:

```typescript
import { z } from "zod";
import { BaseTool, ToolResponse } from "../common/index.js";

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
        const result = this.doSomething(param1, param2);
        return {
          content: [{ type: "text", text: result }],
        };
      }
    );
  }

  private doSomething(param1: string, param2?: number): string {
    return `Processed: ${param1}, ${param2 ?? "N/A"}`;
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

Add the following to your client's MCP configuration file:

```json
{
  "mcpServers": {
    "mcp-server-starter-ts": {
      "url": "http://localhost:3000/mcp"
    }
  }
}
```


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
- **Linting:** ESLint 10 (flat config) + typescript-eslint
- **Formatting:** Prettier 3
- **Dev Tools:** tsx (hot-reload), MCP Inspector

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-tool`)
3. Commit your changes (`git commit -m 'Add amazing tool'`)
4. Push to the branch (`git push origin feature/amazing-tool`)
5. Open a Pull Request

## License

MIT — use this however you want.
