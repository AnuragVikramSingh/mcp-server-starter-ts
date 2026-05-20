import { BaseResource } from "../common/index.js";
import { ServerConfig } from "../config.js";

export class ServerInfoResource extends BaseResource {
  private config: ServerConfig;

  constructor(
    server: ConstructorParameters<typeof BaseResource>[0],
    config: ServerConfig
  ) {
    super(server);
    this.config = config;
  }

  public register(): void {
    this.server.registerResource(
      "server-info",
      "server://info",
      {},
      async (uri) => {
        return {
          contents: [
            {
              uri: uri.href,
              mimeType: "application/json",
              text: JSON.stringify(
                {
                  name: this.config.name,
                  version: this.config.version,
                  description: this.config.description,
                  capabilities: ["tools", "resources", "prompts"],
                  uptime: process.uptime(),
                },
                null,
                2
              ),
            },
          ],
        };
      }
    );
  }
}
