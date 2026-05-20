import { z } from "zod";
import { BasePrompt } from "../common/index.js";

export class SummarizePrompt extends BasePrompt {
  public register(): void {
    this.server.registerPrompt(
      "summarize",
      {
        description: "Generate a summary prompt for the given content",
        argsSchema: {
          content: z.string().describe("The content to summarize"),
          style: z
            .enum(["brief", "detailed", "bullet-points"])
            .optional()
            .describe("The style of summary to generate"),
        },
      },
      ({ content, style }) => {
        const instruction = this.getStyleInstruction(style);
        return {
          messages: [
            {
              role: "user" as const,
              content: {
                type: "text" as const,
                text: `${instruction}\n\nContent to summarize:\n${content}`,
              },
            },
          ],
        };
      }
    );
  }

  private getStyleInstruction(
    style?: "brief" | "detailed" | "bullet-points"
  ): string {
    switch (style) {
      case "brief":
        return "Provide a brief 2-3 sentence summary.";
      case "bullet-points":
        return "Summarize as bullet points.";
      case "detailed":
      default:
        return "Provide a detailed summary covering all key points.";
    }
  }
}
