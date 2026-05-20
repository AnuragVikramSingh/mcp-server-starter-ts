import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BaseRegistry, BasePrompt } from "../common/index.js";
import { CodeReviewPrompt } from "../prompts/code-review.prompt.js";
import { SummarizePrompt } from "../prompts/summarize.prompt.js";

export class PromptRegistry extends BaseRegistry<BasePrompt> {
  constructor(server: McpServer) {
    super(server, "PromptRegistry");
  }

  protected createItems(): BasePrompt[] {
    return [
      new CodeReviewPrompt(this.server),
      new SummarizePrompt(this.server),
    ];
  }
}
