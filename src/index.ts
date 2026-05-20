#!/usr/bin/env node

import { createRequire } from "module";
import { MCPServerApp } from "./server.js";
import { ServerConfig } from "./config.js";

const require = createRequire(import.meta.url);
const pkg = require("../package.json");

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
