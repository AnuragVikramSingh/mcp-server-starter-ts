import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BaseRegistry, BaseTool } from "../common/index.js";
import { HelloWorldTool } from "../tools/hello-world.tool.js";
import { CalculatorTool } from "../tools/calculator.tool.js";
import { FetchJsonTool } from "../tools/fetch-json.tool.js";

export class ToolRegistry extends BaseRegistry<BaseTool> {
  constructor(server: McpServer) {
    super(server, "ToolRegistry");
  }

  protected createItems(): BaseTool[] {
    return [
      new HelloWorldTool(this.server),
      new CalculatorTool(this.server),
      new FetchJsonTool(this.server),
    ];
  }
}
