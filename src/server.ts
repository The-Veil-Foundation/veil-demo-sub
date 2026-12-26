import { existsSync, readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { handleRequest } from "./handler";
import type { NodeOverridesMap } from "./presets";

function loadNodeOverrides(): NodeOverridesMap | undefined {
  const overrides: NodeOverridesMap = {};

  const localPath = resolve(process.cwd(), "nodes.local.json");
  if (existsSync(localPath)) {
    try {
      const parsed = JSON.parse(readFileSync(localPath, "utf8")) as NodeOverridesMap;
      Object.assign(overrides, parsed);
    } catch (err) {
      console.warn(`[veil-demo-sub] Failed to parse nodes.local.json:`, err);
    }
  }

  const envHost = process.env.DEMO_HOST_OVERRIDE?.trim();
  const envPort = process.env.DEMO_PORT_OVERRIDE ? Number(process.env.DEMO_PORT_OVERRIDE) : undefined;
  if (envHost || (envPort && Number.isFinite(envPort))) {
    overrides["*"] = {
      ...overrides["*"],
      ...(envHost ? { host: envHost } : {}),
      ...(envPort && Number.isFinite(envPort) ? { port: envPort } : {}),
    };
  }

  return Object.keys(overrides).length > 0 ? overrides : undefined;
}

function getLanIpv4(): string | null {
  const nets = networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === "IPv4" && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

const port = Number(process.env.PORT || 8787);
const hostname = process.env.HOST || "0.0.0.0";
const publicBaseUrl = process.env.PUBLIC_URL?.trim() || undefined;
const nodeOverrides = loadNodeOverrides();

const server = Bun.serve({
  hostname,
  port,
  fetch: (req) => handleRequest(req, { publicBaseUrl, nodeOverrides }),
});

const lanIp = getLanIpv4();

console.log(`\nveil-demo-sub listening on http://${hostname}:${server.port}`);
console.log(`  Dashboard:   http://localhost:${server.port}/`);
console.log(`  Showcase EN: http://localhost:${server.port}/sub/showcase-en`);
console.log(`  Showcase RU: http://localhost:${server.port}/sub/showcase-ru`);
if (lanIp) {
  console.log(`  LAN (phone): http://${lanIp}:${server.port}/`);
}
if (publicBaseUrl) {
  console.log(`  Public URL:  ${publicBaseUrl}`);
}
if (nodeOverrides) {
  console.log(`  Overrides:   active (${Object.keys(nodeOverrides).join(", ")})`);
}
console.log("");
