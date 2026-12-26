import QRCode from "qrcode";
import {
  DEFAULT_PRESET_ID,
  buildNodeUri,
  catalog,
  encodeUtf8Base64,
  selectPresetNodes,
  type DemoPreset,
  type NodeOverridesMap,
} from "./presets";

const BYTES_PER_GB = 1024 * 1024 * 1024;
const SECONDS_PER_DAY = 86_400;

export interface HandlerOptions {
  now?: () => Date;
  publicBaseUrl?: string;
  nodeOverrides?: NodeOverridesMap;
}

export interface ResolvedSubscription {
  presetId: string;
  preset: DemoPreset;
  headers: Record<string, string>;
  plainBody: string;
  base64Body: string;
  nodeCount: number;
  resolvedMeta: {
    profileTitle?: string;
    announce?: string;
    uploadBytes?: number;
    downloadBytes?: number;
    totalBytes?: number;
    expireEpoch?: number;
    refillDate?: string;
    updateIntervalHours?: number;
    supportUrl?: string;
    webPageUrl?: string;
    hwidStatus?: string;
  };
}

function parseOptionalNumber(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatGb(bytes: number): string {
  const gb = bytes / BYTES_PER_GB;
  return gb >= 100 ? `${gb.toFixed(0)} GB` : `${gb.toFixed(1)} GB`;
}

export function resolveSubscription(
  presetId: string,
  searchParams: URLSearchParams,
  options: HandlerOptions = {},
): ResolvedSubscription | null {
  const preset = catalog.presets[presetId];
  if (!preset) return null;

  const now = (options.now ?? (() => new Date()))();
  const nowSec = Math.floor(now.getTime() / 1000);

  const nodes = selectPresetNodes(preset);
  const locale = preset.locale ?? "en";
  const uris = nodes.map((node) => buildNodeUri(node, options.nodeOverrides, locale));
  const plainBody = uris.join("\n");
  const base64Body = encodeUtf8Base64(plainBody);

  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Expose-Headers":
      "Profile-Title, Announce, Subscription-Userinfo, Profile-Update-Interval, Support-Url, Profile-Web-Page-Url, Subscription-Refill-Date, X-Hwid-Active, X-Hwid-Max-Devices-Reached, X-Hwid-Not-Supported",
  };

  const resolvedMeta: ResolvedSubscription["resolvedMeta"] = {};

  if (!preset.omitMetadataHeaders) {
    const title = searchParams.get("title")?.trim() || preset.profileTitle;
    const announce = searchParams.get("announce")?.trim() || preset.announce;

    const usedGbOverride = parseOptionalNumber(searchParams.get("used_gb"));
    const totalGbOverride = parseOptionalNumber(searchParams.get("total_gb"));
    const daysOverride = parseOptionalNumber(searchParams.get("days"));
    const refillDaysOverride = parseOptionalNumber(searchParams.get("refill_days"));

    const uploadGb =
      usedGbOverride !== undefined ? Math.max(0, usedGbOverride * 0.3) : (preset.uploadGb ?? 0);
    const downloadGb =
      usedGbOverride !== undefined ? Math.max(0, usedGbOverride * 0.7) : (preset.downloadGb ?? 0);
    const totalGb = totalGbOverride !== undefined ? Math.max(0, totalGbOverride) : (preset.totalGb ?? 0);

    const expireOffsetDays =
      daysOverride !== undefined ? (daysOverride === 0 ? null : daysOverride) : preset.expireOffsetDays;
    const refillOffsetDays =
      refillDaysOverride !== undefined
        ? refillDaysOverride === 0
          ? null
          : refillDaysOverride
        : preset.refillOffsetDays;

    const uploadBytes = Math.round(uploadGb * BYTES_PER_GB);
    const downloadBytes = Math.round(downloadGb * BYTES_PER_GB);
    const totalBytes = Math.round(totalGb * BYTES_PER_GB);
    const expireEpoch =
      expireOffsetDays === null || expireOffsetDays === undefined
        ? 0
        : nowSec + Math.round(expireOffsetDays * SECONDS_PER_DAY);

    headers["Subscription-Userinfo"] =
      `upload=${uploadBytes}; download=${downloadBytes}; total=${totalBytes}; expire=${expireEpoch}`;
    resolvedMeta.uploadBytes = uploadBytes;
    resolvedMeta.downloadBytes = downloadBytes;
    resolvedMeta.totalBytes = totalBytes;
    resolvedMeta.expireEpoch = expireEpoch;

    if (title) {
      headers["Profile-Title"] = `base64:${encodeUtf8Base64(title)}`;
      resolvedMeta.profileTitle = title;
    }

    if (announce) {
      headers["Announce"] = `base64:${encodeUtf8Base64(announce)}`;
      resolvedMeta.announce = announce;
    }

    if (preset.updateIntervalHours && preset.updateIntervalHours > 0) {
      headers["Profile-Update-Interval"] = String(preset.updateIntervalHours);
      resolvedMeta.updateIntervalHours = preset.updateIntervalHours;
    }

    if (preset.supportUrl) {
      headers["Support-Url"] = preset.supportUrl;
      resolvedMeta.supportUrl = preset.supportUrl;
    }

    if (preset.webPageUrl) {
      headers["Profile-Web-Page-Url"] = preset.webPageUrl;
      resolvedMeta.webPageUrl = preset.webPageUrl;
    }

    if (refillOffsetDays !== null && refillOffsetDays !== undefined) {
      const refillDate = formatIsoDateUtc(new Date(now.getTime() + refillOffsetDays * SECONDS_PER_DAY * 1000));
      headers["Subscription-Refill-Date"] = refillDate;
      resolvedMeta.refillDate = refillDate;
    }

    if (preset.hwidStatus && preset.hwidStatus !== "none") {
      resolvedMeta.hwidStatus = preset.hwidStatus;
      if (preset.hwidStatus === "active") {
        headers["X-Hwid-Active"] = "true";
      } else if (preset.hwidStatus === "maxDevicesReached") {
        headers["X-Hwid-Max-Devices-Reached"] = "true";
      } else if (preset.hwidStatus === "notSupported") {
        headers["X-Hwid-Not-Supported"] = "true";
      }
    }
  }

  return {
    presetId,
    preset,
    headers,
    plainBody,
    base64Body,
    nodeCount: nodes.length,
    resolvedMeta,
  };
}

function resolveBaseUrl(req: Request, options: HandlerOptions): string {
  if (options.publicBaseUrl) {
    return options.publicBaseUrl.replace(/\/+$/, "");
  }
  const url = new URL(req.url);
  return `${url.protocol}//${url.host}`;
}

async function renderDashboard(baseUrl: string, options: HandlerOptions): Promise<string> {
  const entries = Object.entries(catalog.presets);
  const cards = await Promise.all(
    entries.map(async ([id, preset]) => {
      const subUrl = `${baseUrl}/sub/${id}`;
      const deepLink = `veil://add/${subUrl}`;
      const resolved = resolveSubscription(id, new URLSearchParams(), options)!;
      const qrSvg = await QRCode.toString(subUrl, {
        type: "svg",
        margin: 1,
        width: 148,
        color: { dark: "#0b0d12", light: "#ffffff" },
      });

      const meta = resolved.resolvedMeta;
      const usedBytes = (meta.uploadBytes ?? 0) + (meta.downloadBytes ?? 0);
      const totalBytes = meta.totalBytes ?? 0;
      const pct = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;

      const trafficLabel = preset.omitMetadataHeaders
        ? "No metadata headers"
        : totalBytes === 0
          ? `${formatGb(usedBytes)} / Unlimited`
          : `${formatGb(usedBytes)} / ${formatGb(totalBytes)} (${pct}%)`;

      const badge =
        preset.category === "showcase"
          ? `<span class="badge badge-showcase">Showcase</span>`
          : `<span class="badge badge-qa">QA</span>`;

      const hwidTag = meta.hwidStatus
        ? `<span class="pill">HWID: ${escapeHtml(meta.hwidStatus)}</span>`
        : "";
      const refillTag = meta.refillDate
        ? `<span class="pill">Refill: ${escapeHtml(meta.refillDate)}</span>`
        : "";

      return `
        <article class="card">
          <div class="card-main">
            <div class="card-head">
              <div>
                <div class="title-row">
                  <h2>${escapeHtml(preset.label)}</h2>
                  ${badge}
                </div>
                <p class="summary">${escapeHtml(preset.summary)}</p>
              </div>
            </div>

            ${
              meta.announce
                ? `<div class="announce">${escapeHtml(meta.announce)}</div>`
                : ""
            }

            <div class="meta-row">
              <span class="pill">${resolved.nodeCount} servers</span>
              <span class="pill">${escapeHtml(trafficLabel)}</span>
              ${refillTag}
              ${hwidTag}
            </div>

            ${
              !preset.omitMetadataHeaders && totalBytes > 0
                ? `<div class="bar"><div class="bar-fill ${pct >= 85 ? "bar-warn" : ""}" style="width:${pct}%"></div></div>`
                : ""
            }

            <div class="url-box">
              <code>${escapeHtml(subUrl)}</code>
            </div>

            <div class="actions">
              <button class="btn btn-primary" data-copy="${escapeHtml(subUrl)}">Copy URL</button>
              <a class="btn btn-secondary" href="${escapeHtml(deepLink)}">Open in Veil</a>
              <a class="btn btn-ghost" href="${escapeHtml(subUrl)}?format=plain" target="_blank" rel="noreferrer">Inspect</a>
            </div>
          </div>
          <div class="qr-wrap" title="Scan to import ${escapeHtml(preset.label)}">
            ${qrSvg}
            <span class="qr-caption">Scan in Veil</span>
          </div>
        </article>
      `;
    }),
  );

  const nodesList = catalog.nodes
    .map(
      (n) =>
        `<li><span>${escapeHtml(n.name)}</span><code>${escapeHtml(n.protocol)}</code></li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>veil-demo-sub · Demo Subscriptions</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0d12;
      --panel: #131722;
      --panel-2: #191f2e;
      --border: rgba(255, 255, 255, 0.08);
      --text: #eef1f7;
      --muted: #9aa3b5;
      --accent: #6c8cff;
      --accent-soft: rgba(108, 140, 255, 0.14);
      --warn: #f59e0b;
      --ok: #34d399;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, system-ui, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container {
      max-width: 1020px;
      margin: 0 auto;
      padding: 36px 20px 64px;
    }
    header {
      margin-bottom: 28px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      flex-wrap: wrap;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 26px;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 0;
      color: var(--muted);
      font-size: 14px;
    }
    .grid {
      display: grid;
      gap: 16px;
    }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 18px;
      align-items: center;
    }
    @media (max-width: 720px) {
      .card { grid-template-columns: 1fr; }
      .qr-wrap { justify-self: start; }
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .card h2 {
      margin: 0;
      font-size: 17px;
    }
    .summary {
      margin: 4px 0 12px;
      color: var(--muted);
      font-size: 13px;
    }
    .badge {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .badge-showcase {
      background: var(--accent-soft);
      color: #a7bcff;
    }
    .badge-qa {
      background: rgba(255, 255, 255, 0.07);
      color: var(--muted);
    }
    .announce {
      background: var(--panel-2);
      border-left: 3px solid var(--accent);
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 13px;
      margin-bottom: 12px;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }
    .pill {
      font-size: 12px;
      color: var(--muted);
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid var(--border);
      padding: 2px 8px;
      border-radius: 6px;
    }
    .bar {
      height: 6px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.08);
      overflow: hidden;
      margin-bottom: 12px;
    }
    .bar-fill {
      height: 100%;
      background: var(--accent);
      border-radius: 999px;
    }
    .bar-warn { background: var(--warn); }
    .url-box {
      background: #090b10;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      margin-bottom: 12px;
      overflow-x: auto;
    }
    .url-box code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #cfd8ec;
      white-space: nowrap;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .btn {
      appearance: none;
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn-primary {
      background: var(--accent);
      color: #080b12;
    }
    .btn-secondary {
      background: var(--panel-2);
      border-color: var(--border);
      color: var(--text);
    }
    .btn-ghost {
      background: transparent;
      border-color: var(--border);
      color: var(--muted);
    }
    .qr-wrap {
      background: #ffffff;
      padding: 10px 10px 8px;
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }
    .qr-wrap svg {
      display: block;
      width: 132px;
      height: 132px;
    }
    .qr-caption {
      font-size: 11px;
      font-weight: 600;
      color: #1f2430;
    }
    .nodes-panel {
      margin-top: 28px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px;
    }
    .nodes-panel h3 {
      margin: 0 0 12px;
      font-size: 15px;
    }
    .nodes-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 8px;
    }
    .nodes-list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: var(--panel-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 13px;
    }
    .nodes-list code {
      font-size: 11px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <main class="container">
    <header>
      <div>
        <h1>veil-demo-sub</h1>
        <p class="subtitle">Unified demo subscriptions for Veil mockups, screenshots, and cross-platform QA.</p>
      </div>
      <a class="btn btn-ghost" href="/api/presets" target="_blank" rel="noreferrer">JSON API</a>
    </header>

    <section class="grid">
      ${cards.join("\n")}
    </section>

    <section class="nodes-panel">
      <h3>Curated Server List (${catalog.nodes.length} locations)</h3>
      <ul class="nodes-list">
        ${nodesList}
      </ul>
    </section>
  </main>

  <script>
    document.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const value = btn.getAttribute("data-copy");
        if (!value) return;
        try {
          await navigator.clipboard.writeText(value);
          const original = btn.textContent;
          btn.textContent = "Copied!";
          setTimeout(() => { btn.textContent = original; }, 1400);
        } catch {
          prompt("Copy subscription URL:", value);
        }
      });
    });
  </script>
</body>
</html>`;
}

export async function handleRequest(
  req: Request,
  options: HandlerOptions = {},
): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
        "Access-Control-Allow-Headers": "*",
      },
    });
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (path === "/health") {
    return Response.json({ ok: true, presets: Object.keys(catalog.presets).length });
  }

  if (path === "/api/presets") {
    const baseUrl = resolveBaseUrl(req, options);
    const list = Object.keys(catalog.presets).map((id) => {
      const resolved = resolveSubscription(id, url.searchParams, options)!;
      return {
        id,
        label: resolved.preset.label,
        category: resolved.preset.category,
        summary: resolved.preset.summary,
        url: `${baseUrl}/sub/${id}`,
        deepLink: `veil://add/${baseUrl}/sub/${id}`,
        nodeCount: resolved.nodeCount,
        meta: resolved.resolvedMeta,
      };
    });
    return Response.json({ presets: list });
  }

  if (path === "/sub" || path.startsWith("/sub/")) {
    const presetId = path === "/sub" ? DEFAULT_PRESET_ID : decodeURIComponent(path.slice(5));
    const resolved = resolveSubscription(presetId, url.searchParams, options);
    if (!resolved) {
      return Response.json(
        {
          error: `Unknown preset "${presetId}"`,
          available: Object.keys(catalog.presets),
        },
        { status: 404 },
      );
    }

    const format = url.searchParams.get("format")?.toLowerCase();
    const body = format === "plain" ? resolved.plainBody : resolved.base64Body;

    return new Response(req.method === "HEAD" ? null : body, {
      status: 200,
      headers: resolved.headers,
    });
  }

  if (path === "/") {
    const baseUrl = resolveBaseUrl(req, options);
    const html = await renderDashboard(baseUrl, options);
    return new Response(req.method === "HEAD" ? null : html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  return new Response("Not Found", { status: 404 });
}
