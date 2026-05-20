import { z } from "zod";
import { BaseTool, ToolResponse } from "../common/index.js";

export class CalculatorTool extends BaseTool {
  public register(): void {
    this.server.registerTool(
      "calculate",
      {
        description: "Perform basic arithmetic operations",
        inputSchema: {
          operation: z
            .enum(["add", "subtract", "multiply", "divide"])
            .describe("The arithmetic operation to perform"),
          a: z.number().describe("First operand"),
          b: z.number().describe("Second operand"),
        },
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ operation, a, b }) => {
        const result = this.compute(operation, a, b);

        if (result.error) {
          return ToolResponse.error(result.error);
        }

        return ToolResponse.success(`${a} ${operation} ${b} = ${result.value}`);
      }
    );
  }

  private compute(
    operation: "add" | "subtract" | "multiply" | "divide",
    a: number,
    b: number
  ): { value?: number; error?: string } {
    switch (operation) {
      case "add":
        return { value: a + b };
      case "subtract":
        return { value: a - b };
      case "multiply":
        return { value: a * b };
      case "divide":
        if (b === 0) {
          return { error: "Error: Division by zero" };
        }
        return { value: a / b };
    }
  }
}
