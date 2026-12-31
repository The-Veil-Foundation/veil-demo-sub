# veil-demo-sub

Unified demo subscription server for **Veil** mockups, screenshots, videos, and cross-platform QA (`veil-macos`, `veil-ios`, `veil-android`, `veil-desktop`).

Serves consistent server lists and full Remnawave/Happ headers (`Profile-Title`, `Announce`, `Subscription-Userinfo`, `Support-Url`, `Profile-Web-Page-Url`, `Subscription-Refill-Date`, `Profile-Update-Interval`, `X-Hwid-*`) with dynamic relative dates that never expire.

## Quick Start

### Bun (local CLI)

```bash
bun install
bun run start
```

Open `http://localhost:8787/` to see all presets, copy links, launch `veil://add/...`, or scan QR codes from iOS/Android.

### Docker

```bash
docker compose up --build
```

Or directly:

```bash
docker build -t veil-demo-sub .
docker run --rm -p 8787:8787 veil-demo-sub
```

### Cloudflare Workers (optional permanent HTTPS URL)

```bash
npx wrangler deploy
```

`src/worker.ts` reuses the exact same Fetch API handler (`src/handler.ts`) — useful when importing demo subscriptions on physical iPhones/Android devices without relying on local LAN IP/HTTP.

## Presets

| Endpoint | Purpose |
| --- | --- |
| `/sub` or `/sub/showcase-en` | Default English mockup preset (8 locations, 42.8 / 200 GB, +24d expire, +12d refill, announce, support & web links, HWID active) |
| `/sub/showcase-ru` | Same showcase preset with Russian `announce` |
| `/sub/unlimited` | Unlimited traffic (`total=0`) & no expiration (`expire=0`) |
| `/sub/almost-full` | 92% traffic used, expires in 3 days (warning states) |
| `/sub/expired` | Expired 2 days ago (expired badge / renewal UI) |
| `/sub/hwid-limit` | `X-Hwid-Max-Devices-Reached: true` (device limit refusal UI) |
| `/sub/minimal` | Raw node list without metadata headers |

## Query Overrides

Tweak any preset on the fly without editing `presets/presets.json`:

```text
/sub/showcase-ru?used_gb=85&total_gb=200&days=14&title=My+Provider&announce=Custom+banner
/sub/showcase-en?format=plain
```

Supported params: `format=plain`, `title`, `announce`, `used_gb`, `total_gb`, `days` (`0` = never expires, negative = expired), `refill_days`.

## Live-Ping Override (optional)

Committed presets use safe RFC 2606 `.example` hosts so they never contact third-party servers. If you want live green latency numbers during a screenshot/video shoot, create a gitignored `nodes.local.json`:

```json
{
  "*": {
    "host": "your-test-server.example.net",
    "port": 443
  },
  "nl-ams": {
    "uri": "vless://your-real-test-link"
  }
}
```

Or pass env vars:

```bash
DEMO_HOST_OVERRIDE=203.0.113.10 DEMO_PORT_OVERRIDE=443 bun run start
```

## Development

```bash
bun test
bun run typecheck
```

## License

Copyright (c) 2026 The Veil Foundation. Licensed under the **MIT License** — see [LICENSE](LICENSE).
