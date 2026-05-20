import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { BaseRegistry, BaseResource } from "../common/index.js";
import { ServerConfig } from "../config.js";
import { ServerInfoResource } from "../resources/server-info.resource.js";
import { DocsResource } from "../resources/environment.resource.js";

export class ResourceRegistry extends BaseRegistry<BaseResource> {
  private config: ServerConfig;

  constructor(server: McpServer, config: ServerConfig) {
    super(server, "ResourceRegistry");
    this.config = config;
  }

  protected createItems(): BaseResource[] {
    return [
      new ServerInfoResource(this.server, this.config),
      new DocsResource(this.server),
    ];
  }
}
