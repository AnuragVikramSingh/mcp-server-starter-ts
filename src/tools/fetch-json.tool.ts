import { z } from "zod";
import { BaseTool, ToolResponse } from "../common/index.js";

export class FetchJsonTool extends BaseTool {
  public register(): void {
    this.server.registerTool(
      "fetch_json",
      {
        description: "Fetch JSON data from a URL",
        inputSchema: {
          url: z.string().url().describe("The URL to fetch JSON from"),
          headers: z
            .record(z.string(), z.string())
            .optional()
            .describe("Optional HTTP headers to include"),
        },
        annotations: { openWorldHint: true },
      },
      async ({ url, headers }) => {
        return ToolResponse.wrap(() => this.execute(url, headers));
      }
    );
  }

  private async execute(url: string, headers?: Record<string, string>) {
    const response = await fetch(url, {
      headers: headers ?? {},
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      return ToolResponse.error(
        `HTTP Error: ${response.status} ${response.statusText}`
      );
    }

    const data = await response.json();
    return ToolResponse.json(data);
  }
}
