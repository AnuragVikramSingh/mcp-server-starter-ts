export class ServerConfig {
  public readonly name: string;
  public readonly version: string;
  public readonly description: string;
  public readonly port: number;

  constructor(options?: Partial<ServerConfigOptions>) {
    this.name = options?.name ?? "mcp-server-starter-ts";
    this.version = options?.version ?? "1.0.0";
    this.description =
      options?.description ??
      "An enterprise-ready TypeScript starter for building MCP servers";

    const port = options?.port ?? parseInt(process.env.PORT ?? "3000", 10);
    if (isNaN(port) || port < 1 || port > 65535) {
      throw new Error(
        `Invalid PORT: must be a number between 1 and 65535, got '${options?.port ?? process.env.PORT ?? "3000"}'`
      );
    }
    this.port = port;
  }
}

export interface ServerConfigOptions {
  name: string;
  version: string;
  description: string;
  port: number;
}
