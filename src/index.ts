#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { MCPServerApp } from "./server.js";
import { ServerConfig } from "./config.js";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf-8")
) as { name: string; version: string; description: string };

const config = new ServerConfig({
  name: pkg.name,
  version: pkg.version,
  description: pkg.description,
});

const app = new MCPServerApp(config);
app.start().catch((error) => {
  console.error("Fatal error starting server:", error);
  process.exit(1);
});
