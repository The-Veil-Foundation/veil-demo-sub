import rawCatalog from "../presets/presets.json";

export type NodeProtocol =
  | "vless-reality"
  | "vless-xhttp"
  | "hysteria2"
  | "trojan"
  | "shadowsocks";

export interface DemoNode {
  id: string;
  name: string;
  nameRu?: string;
  protocol: NodeProtocol;
  host: string;
  port: number;
  uuid?: string;
  password?: string;
  method?: string;
  sni?: string;
  pbk?: string;
  sid?: string;
  path?: string;
}

export type HwidStatus = "none" | "active" | "notSupported" | "maxDevicesReached";

export interface DemoPreset {
  label: string;
  summary: string;
  category: "showcase" | "qa";
  locale?: "en" | "ru";
  omitMetadataHeaders?: boolean;
  profileTitle?: string;
  announce?: string;
  uploadGb?: number;
  downloadGb?: number;
  totalGb?: number;
  expireOffsetDays?: number | null;
  refillOffsetDays?: number | null;
  updateIntervalHours?: number;
  supportUrl?: string;
  webPageUrl?: string;
  hwidStatus?: HwidStatus;
  nodeIds?: string[];
}

export interface NodeOverride {
  host?: string;
  port?: number;
  uri?: string;
}

export type NodeOverridesMap = Record<string, NodeOverride>;

export interface PresetCatalog {
  nodes: DemoNode[];
  presets: Record<string, DemoPreset>;
}

export const DEFAULT_PRESET_ID = "showcase-en";

export const catalog: PresetCatalog = rawCatalog as PresetCatalog;

export function encodeUtf8Base64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function buildNodeUri(
  node: DemoNode,
  overrides?: NodeOverridesMap,
  locale: "en" | "ru" = "en",
): string {
  const specific = overrides?.[node.id];
  const wildcard = overrides?.["*"];
  const override = specific ?? wildcard;
  const displayName = locale === "ru" && node.nameRu ? node.nameRu : node.name;

  if (override?.uri) {
    const base = override.uri.split("#")[0];
    return `${base}#${encodeURIComponent(displayName)}`;
  }

  const host = override?.host || node.host;
  const port = override?.port || node.port;
  const fragment = encodeURIComponent(displayName);

  switch (node.protocol) {
    case "vless-reality": {
      const params = new URLSearchParams({
        encryption: "none",
        flow: "xtls-rprx-vision",
        security: "reality",
        sni: node.sni || "www.microsoft.com",
        fp: "chrome",
        pbk: node.pbk || "mN9pQ2rS5tU8vW1xY4zA7bC0dE3fG6hI9jK2lM5nO8p",
        sid: node.sid || "6ba85179e30d4fc2",
        type: "tcp",
      });
      return `vless://${node.uuid}@${host}:${port}?${params.toString()}#${fragment}`;
    }
    case "vless-xhttp": {
      const params = new URLSearchParams({
        encryption: "none",
        security: "tls",
        sni: node.sni || host,
        fp: "chrome",
        type: "xhttp",
        path: node.path || "/veil-xhttp",
        mode: "auto",
      });
      return `vless://${node.uuid}@${host}:${port}?${params.toString()}#${fragment}`;
    }
    case "hysteria2": {
      const params = new URLSearchParams({
        sni: node.sni || host,
        alpn: "h3",
      });
      return `hysteria2://${encodeURIComponent(node.password || "veil-demo")}@${host}:${port}/?${params.toString()}#${fragment}`;
    }
    case "trojan": {
      const params = new URLSearchParams({
        security: "tls",
        sni: node.sni || host,
        fp: "chrome",
        type: "tcp",
      });
      return `trojan://${encodeURIComponent(node.password || "veil-demo")}@${host}:${port}?${params.toString()}#${fragment}`;
    }
    case "shadowsocks": {
      const creds = encodeUtf8Base64(`${node.method || "chacha20-ietf-poly1305"}:${node.password || "veil-demo"}`);
      return `ss://${creds}@${host}:${port}#${fragment}`;
    }
  }
}

export function selectPresetNodes(preset: DemoPreset, allNodes: DemoNode[] = catalog.nodes): DemoNode[] {
  if (!preset.nodeIds || preset.nodeIds.length === 0) {
    return allNodes;
  }
  const wanted = new Set(preset.nodeIds);
  return allNodes.filter((n) => wanted.has(n.id));
}
