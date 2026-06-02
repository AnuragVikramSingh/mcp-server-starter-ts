import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Logger } from "../logger.js";

/**
 * Base class for all MCP capabilities (tools, resources, prompts).
 * Provides access to the server instance for registration.
 */
export abstract class BaseCapability {
  constructor(protected readonly server: McpServer) {}

  /** Register this capability with the MCP server. */
  public abstract register(): void;
}

/**
 * Generic registry that manages a collection of MCP capabilities.
 * Extend this class for tools, resources, and prompts.
 *
 * @template T - The capability type (must extend BaseCapability)
 */
export abstract class BaseRegistry<T extends BaseCapability> {
  protected items: T[] = [];
  protected logger: Logger;

  constructor(
    protected readonly server: McpServer,
    registryName: string
  ) {
    this.logger = new Logger(registryName);
  }

  /**
   * Override this method to instantiate all capabilities for this registry.
   */
  protected abstract createItems(): T[];

  /**
   * Register all capabilities with the MCP server.
   */
  public register(): void {
    this.items = this.createItems();
    for (const item of this.items) {
      item.register();
    }
    this.logger.info(`Registered ${this.items.length} item(s)`);
  }
}
