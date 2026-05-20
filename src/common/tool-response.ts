/**
 * Helper class for building consistent MCP tool responses.
 * Reduces boilerplate in tool implementations.
 */
export class ToolResponse {
  /**
   * Create a successful text response.
   */
  public static success(text: string) {
    return {
      content: [{ type: "text" as const, text }],
    };
  }

  /**
   * Create a successful JSON response.
   */
  public static json(data: unknown) {
    return {
      content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    };
  }

  /**
   * Create an error response.
   */
  public static error(message: string) {
    return {
      content: [{ type: "text" as const, text: message }],
      isError: true,
    };
  }

  /**
   * Wrap an async operation with standardized error handling.
   */
  public static async wrap(
    fn: () => Promise<{
      content: { type: "text"; text: string }[];
      isError?: boolean;
    }>
  ) {
    try {
      return await fn();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return ToolResponse.error(`Unexpected error: ${message}`);
    }
  }
}
