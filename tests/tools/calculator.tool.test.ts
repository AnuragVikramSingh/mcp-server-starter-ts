import { describe, it, expect, vi } from "vitest";
import { CalculatorTool } from "../../src/tools/calculator.tool.js";

describe("CalculatorTool", () => {
  function createToolWithHandler() {
    // Create a mock server that captures the registerTool callback
    let handler: (args: {
      operation: string;
      a: number;
      b: number;
    }) => Promise<unknown>;
    const mockServer = {
      registerTool: vi.fn(
        (_name: string, _schema: unknown, cb: typeof handler) => {
          handler = cb;
        }
      ),
    };

    const tool = new CalculatorTool(mockServer as any);
    tool.register();

    return {
      tool,
      mockServer,
      invoke: (args: { operation: string; a: number; b: number }) =>
        handler!(args),
    };
  }

  it("should register the tool with the server", () => {
    const { mockServer } = createToolWithHandler();
    expect(mockServer.registerTool).toHaveBeenCalledWith(
      "calculate",
      expect.objectContaining({ description: expect.any(String) }),
      expect.any(Function)
    );
  });

  it("should add two numbers", async () => {
    const { invoke } = createToolWithHandler();
    const result = await invoke({ operation: "add", a: 2, b: 3 });
    expect(result).toEqual({
      content: [{ type: "text", text: "2 add 3 = 5" }],
    });
  });

  it("should subtract two numbers", async () => {
    const { invoke } = createToolWithHandler();
    const result = await invoke({ operation: "subtract", a: 10, b: 4 });
    expect(result).toEqual({
      content: [{ type: "text", text: "10 subtract 4 = 6" }],
    });
  });

  it("should multiply two numbers", async () => {
    const { invoke } = createToolWithHandler();
    const result = await invoke({ operation: "multiply", a: 3, b: 7 });
    expect(result).toEqual({
      content: [{ type: "text", text: "3 multiply 7 = 21" }],
    });
  });

  it("should divide two numbers", async () => {
    const { invoke } = createToolWithHandler();
    const result = await invoke({ operation: "divide", a: 10, b: 2 });
    expect(result).toEqual({
      content: [{ type: "text", text: "10 divide 2 = 5" }],
    });
  });

  it("should return error for division by zero", async () => {
    const { invoke } = createToolWithHandler();
    const result = await invoke({ operation: "divide", a: 10, b: 0 });
    expect(result).toEqual({
      isError: true,
      content: [{ type: "text", text: "Error: Division by zero" }],
    });
  });
});
