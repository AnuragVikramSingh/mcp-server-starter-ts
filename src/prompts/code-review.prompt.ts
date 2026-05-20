import { z } from "zod";
import { BasePrompt } from "../common/index.js";

export class CodeReviewPrompt extends BasePrompt {
  public register(): void {
    this.server.registerPrompt(
      "code-review",
      {
        description: "Generate a code review prompt for the given code",
        argsSchema: {
          code: z.string().describe("The code to review"),
          language: z
            .string()
            .optional()
            .describe("The programming language of the code"),
          focus: z
            .string()
            .optional()
            .describe(
              "Specific areas to focus on (e.g., security, performance, readability)"
            ),
        },
      },
      ({ code, language, focus }) => {
        const prompt = this.buildPrompt(code, language, focus);
        return {
          messages: [
            {
              role: "user" as const,
              content: { type: "text" as const, text: prompt },
            },
          ],
        };
      }
    );
  }

  private buildPrompt(code: string, language?: string, focus?: string): string {
    const languageHint = language ? ` (${language})` : "";
    const focusHint = focus ? `\nPay special attention to: ${focus}` : "";

    return `Please review the following code${languageHint} and provide feedback on:
- Correctness and potential bugs
- Code style and readability
- Performance considerations
- Security concerns${focusHint}

\`\`\`${language ?? ""}
${code}
\`\`\``;
  }
}
