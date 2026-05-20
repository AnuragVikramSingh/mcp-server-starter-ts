import { z } from "zod";
import { BaseTool, ToolResponse } from "../common/index.js";

export class HelloWorldTool extends BaseTool {
  public register(): void {
    this.server.registerTool(
      "hello_world",
      {
        description:
          "A simple greeting tool that says hello to the provided name",
        inputSchema: {
          name: z.string().describe("The name to greet"),
        },
      },
      async ({ name }) => {
        return ToolResponse.success(
          `Hello, ${name}! Welcome to mcp-server-starter-ts.`
        );
      }
    );
  }
}
