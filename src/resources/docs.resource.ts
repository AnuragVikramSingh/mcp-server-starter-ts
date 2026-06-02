import { ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BaseResource } from "../common/index.js";

const DOCS: Record<string, { title: string; content: string }> = {
  setup: {
    title: "Setup Guide",
    content:
      "Install dependencies with `npm install`, build with `npm run build`, and start with `npm start`.",
  },
  tools: {
    title: "Tools Guide",
    content:
      "Create a class extending BaseTool, implement the register() method, and add it to the ToolRegistry.",
  },
  resources: {
    title: "Resources Guide",
    content:
      "Create a class extending BaseResource, implement register(), and add it to the ResourceRegistry.",
  },
  prompts: {
    title: "Prompts Guide",
    content:
      "Create a class extending BasePrompt, implement register(), and add it to the PromptRegistry.",
  },
};

export class DocsResource extends BaseResource {
  public register(): void {
    const template = new ResourceTemplate("docs://guide/{topic}", {
      list: async () => ({
        resources: Object.entries(DOCS).map(([topic, doc]) => ({
          uri: `docs://guide/${topic}`,
          name: doc.title,
        })),
      }),
      complete: {
        topic: async (value) =>
          Object.keys(DOCS).filter((k) => k.startsWith(value)),
      },
    });

    this.server.registerResource(
      "docs",
      template,
      {},
      async (uri, variables) => {
        const topic = variables.topic as string;
        const doc = DOCS[topic];

        if (!doc) {
          return {
            contents: [
              {
                uri: uri.href,
                mimeType: "text/plain",
                text: `Unknown topic: ${topic}. Available: ${Object.keys(DOCS).join(", ")}`,
              },
            ],
          };
        }

        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "text/plain",
              text: `# ${doc.title}\n\n${doc.content}`,
            },
          ],
        };
      }
    );
  }
}
