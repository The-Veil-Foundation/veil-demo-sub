import { describe, expect, test } from "bun:test";
import { handleRequest } from "../src/handler";
import { catalog } from "../src/presets";

const FIXED_NOW = new Date("2026-12-26T12:00:00Z");
const FIXED_NOW_EPOCH = Math.floor(FIXED_NOW.getTime() / 1000);

function decodeBase64Utf8(value: string): string {
  return Buffer.from(value, "base64").toString("utf8");
}

function decodeHeaderValue(header: string | null): string | null {
  if (!header) return null;
  if (header.startsWith("base64:")) {
    return decodeBase64Utf8(header.slice(7));
  }
  return header;
}

describe("veil-demo-sub handler", () => {
  test("GET /health returns ok", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/health"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; presets: number };
    expect(body.ok).toBe(true);
    expect(body.presets).toBe(Object.keys(catalog.presets).length);
  });

  test("GET /sub and all presets return valid base64 subscriptions without placeholder nodes", async () => {
    const ids = ["", ...Object.keys(catalog.presets)];
    for (const id of ids) {
      const path = id ? `/sub/${id}` : "/sub";
      const res = await handleRequest(new Request(`http://localhost:8787${path}`), {
        now: () => FIXED_NOW,
      });
      expect(res.status).toBe(200);
      const raw = await res.text();
      const decoded = decodeBase64Utf8(raw);
      const lines = decoded.split("\n").filter(Boolean);
      expect(lines.length).toBe(catalog.nodes.length);

      for (const line of lines) {
        expect(line).toMatch(/^(vless|hysteria2|trojan|ss):\/\//);
        // Must never trip veil-core's is_placeholder() checks
        expect(line).not.toContain("00000000-0000-0000-0000-000000000000");
        expect(line).not.toMatch(/@(0\.0\.0\.0|127\.0\.0\.1|localhost|::|::1|unsupported\.com):/i);
      }
    }
  });

  test("showcase-ru encodes Cyrillic announce and full Remnawave headers", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/sub/showcase-ru"), {
      now: () => FIXED_NOW,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("profile-title")).toStartWith("base64:");
    expect(decodeHeaderValue(res.headers.get("profile-title"))).toBe("Veil Cloud");
    expect(res.headers.get("announce")).toStartWith("base64:");
    expect(decodeHeaderValue(res.headers.get("announce"))).toContain("Все 8 локаций онлайн");
    expect(res.headers.get("support-url")).toBe("https://t.me/veil_app");
    expect(res.headers.get("profile-web-page-url")).toBe("https://veil.app");
    expect(res.headers.get("profile-update-interval")).toBe("12");
    expect(res.headers.get("subscription-refill-date")).toBe("2027-01-07");
    expect(res.headers.get("x-hwid-active")).toBe("true");

    const userinfo = res.headers.get("subscription-userinfo")!;
    expect(userinfo).toContain(`expire=${FIXED_NOW_EPOCH + 24 * 86_400}`);
  });

  test("expired preset sets expire in the past", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/sub/expired"), {
      now: () => FIXED_NOW,
    });
    const userinfo = res.headers.get("subscription-userinfo")!;
    const match = userinfo.match(/expire=(\d+)/);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeLessThan(FIXED_NOW_EPOCH);
  });

  test("hwid-limit preset sets X-Hwid-Max-Devices-Reached", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/sub/hwid-limit"), {
      now: () => FIXED_NOW,
    });
    expect(res.headers.get("x-hwid-max-devices-reached")).toBe("true");
    expect(res.headers.get("x-hwid-active")).toBeNull();
  });

  test("minimal preset omits metadata headers", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/sub/minimal"), {
      now: () => FIXED_NOW,
    });
    expect(res.headers.get("profile-title")).toBeNull();
    expect(res.headers.get("announce")).toBeNull();
    expect(res.headers.get("subscription-userinfo")).toBeNull();
  });

  test("query overrides and plain format work", async () => {
    const res = await handleRequest(
      new Request(
        "http://localhost:8787/sub/showcase-en?format=plain&title=Custom+Plan&announce=Hello+World&days=7&total_gb=500&used_gb=100",
      ),
      { now: () => FIXED_NOW },
    );
    expect(res.status).toBe(200);
    expect(decodeHeaderValue(res.headers.get("profile-title"))).toBe("Custom Plan");
    expect(decodeHeaderValue(res.headers.get("announce"))).toBe("Hello World");
    expect(res.headers.get("subscription-userinfo")).toContain(
      `expire=${FIXED_NOW_EPOCH + 7 * 86_400}`,
    );

    const body = await res.text();
    expect(body.startsWith("vless://")).toBe(true);
  });

  test("node overrides replace host and port while keeping pretty names", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/sub/showcase-en?format=plain"), {
      nodeOverrides: {
        "*": { host: "203.0.113.10", port: 8443 },
      },
    });
    const body = await res.text();
    const lines = body.split("\n");
    for (const line of lines) {
      expect(line).toContain("@203.0.113.10:8443");
    }
    expect(lines[0]).toContain(encodeURIComponent("🇳🇱 Amsterdam"));
  });

  test("GET / renders dashboard HTML with inline SVG QR codes and veil://add links", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/"), {
      now: () => FIXED_NOW,
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("<svg");
    expect(html).toContain("veil://add/http://localhost:8787/sub/showcase-en");
    expect(html).toContain("veil://add/http://localhost:8787/sub/showcase-ru");
  });

  test("unknown preset returns 404 with available list", async () => {
    const res = await handleRequest(new Request("http://localhost:8787/sub/does-not-exist"));
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string; available: string[] };
    expect(body.available).toContain("showcase-en");
  });
});
