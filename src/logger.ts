/**
 * Logger utility for MCP servers.
 *
 * Since stdout is reserved for the MCP protocol (stdio transport),
 * all logging must go to stderr. This class provides structured
 * logging with levels and timestamps.
 */
export class Logger {
  private context: string;

  constructor(context: string) {
    this.context = context;
  }

  public info(message: string, data?: unknown): void {
    this.log("INFO", message, data);
  }

  public warn(message: string, data?: unknown): void {
    this.log("WARN", message, data);
  }

  public error(message: string, data?: unknown): void {
    this.log("ERROR", message, data);
  }

  public debug(message: string, data?: unknown): void {
    if (process.env.MCP_DEBUG === "true") {
      this.log("DEBUG", message, data);
    }
  }

  private log(level: string, message: string, data?: unknown): void {
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}] [${level}] [${this.context}]`;

    if (data !== undefined) {
      console.error(`${prefix} ${message}`, data);
    } else {
      console.error(`${prefix} ${message}`);
    }
  }
}
