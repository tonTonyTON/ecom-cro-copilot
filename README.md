# E-com CRO Co-Pilot

AI-powered Conversion Rate Optimization audits for **Polish and European e-commerce** — stores and marketplaces such as Allegro, Shopify, WooCommerce, PrestaShop, Shoper, IdoSell, Magento, Amazon, OLX, Rozetka, Notino and more.

Paste a product/store URL and/or upload up to two screenshots, optionally add your funnel numbers, and get a structured 5‑pillar CRO report with prioritized friction points, quick wins and a ready-to-run A/B test hypothesis — in **Polish, Ukrainian or English**.

> Stack: React 19 · Vite · Tailwind CSS 4 · Express · TypeScript · Google Gemini API (`@google/genai`) · Zod · Vitest

---

## Key features

- **Hybrid pipeline** — deterministic TypeScript analysis (platform detection, HTML marker scanning, funnel maths) feeds verified facts into the LLM prompt, so the model reasons over confirmed data instead of guessing.
- **Cascading Gemini fallback** — resilient model calls with retries, a model chain and graceful grounding degradation (see below).
- **18 PL/EU market markers** detected straight from page HTML.
- **Sales funnel analytics module** — step conversion rates, benchmark comparison, bottleneck detection and revenue-upside estimate.
- **Structured output** — responses are constrained by a JSON schema (5 pillar scores, top 3 friction points, 2 quick wins, 1 A/B hypothesis, P0/P1/P2 priorities).
- **Security-hardened backend** — SSRF protection, strict input validation, rate limiting, concurrency cap and optional bearer-token access.
- **Multilingual** reports (PL / UK / EN), audit history and report export in the UI.

## Architecture

```
 React SPA (Vite)                         Express API (TypeScript, tsx)
┌────────────────────┐   POST /api/audit  ┌──────────────────────────────────────────────┐
│ AuditInputPanel    │ ─────────────────▶ │ security/   rate limit · concurrency · token │
│ FunnelCard         │                    │             Zod validation · SSRF guard      │
│ ResultsDashboard   │                    │                                              │
│ HistoryView        │                    │ services/                                    │
└────────────────────┘                    │  scrape.ts   safe HTML fetch → metadata      │
          ▲                               │  platform.ts platform + 18 local markers     │
          │  JSON report + warnings       │  funnel.ts   funnel maths & bottleneck       │
          │                               │  prompt.ts   system/user prompt builder      │
          └────────────────────────────── │  gemini.ts   model chain, retries, grounding │
                                          │  report.ts / warnings.ts  normalize output   │
                                          └──────────────────────────────────────────────┘
```

| Path | Responsibility |
| --- | --- |
| `server/routes/audit.ts` | `/api/audit` orchestration |
| `server/security/` | SSRF guard, input validation, abuse protection |
| `server/services/` | scraping, platform/marker detection, funnel, prompt, Gemini, report normalization |
| `server/schemas/` | Zod request schemas |
| `src/` | React UI (input panel, dashboard, funnel card, history) |
| `tests/` | Vitest + Supertest suites |

### Request flow

1. Validate the request (Zod, URL sanitisation, image MIME/size limits) and pass abuse protection.
2. Scrape lightweight page metadata through the SSRF-safe fetcher (4 s timeout, ≤350 KB, ≤3 redirects, ports 80/443 only).
3. Detect the platform (marketplace vs. standalone) and scan for the 18 local markers.
4. If funnel data was supplied, compute the funnel analysis locally.
5. Build the prompt: framework for the detected platform type + **verified signals** + trusted funnel metrics.
6. Call Gemini (with Google Search grounding when a URL is given), normalize the response and attach any fallback warnings.

## Hybrid pipeline: TypeScript + Gemini with cascading fallback

Facts that can be computed deterministically are computed in TypeScript; the LLM is used for judgement and recommendations. The prompt marks detected markers as *confirmed present* and everything else as *not found in static HTML (unverified)* — the model may not contradict confirmed facts and cannot claim absence without corroboration.

`server/services/gemini.ts` degrades gracefully instead of failing:

1. **503 (overloaded)** → up to 2 retries per model with a pause between attempts.
2. **503 / 429 / 404** → fail over to the next model in the chain (`GEMINI_MODEL` → `GEMINI_FALLBACK_MODELS`).
3. **Grounded call rejected with 400** (grounding + response schema) → retry grounded with prompt-enforced JSON.
4. **Search-grounding quota (429)** → retry ungrounded with a structured response schema.

Every fallback taken is returned to the user as a warning in the report, so degraded results are never silent.

## 18 Polish / European e-commerce markers

Detected from the page HTML and scripts (`server/services/platform.ts`):

| Category | Markers |
| --- | --- |
| **Payment (7)** | BLIK, PayPo, Klarna, Przelewy24 (P24), PayU, Apple Pay, Google Pay |
| **Delivery (5)** | InPost / Paczkomaty, DPD, DHL, Orlen Paczka, free-shipping threshold (PL / EN / UK phrasing) |
| **Trust & EU regulation (6)** | Omnibus (lowest price from 30 days), RODO / GDPR, 14-day returns, 30-day returns, NIP / REGON |

Platform detection covers Allegro, OLX, Amazon, Rozetka, Prom.ua, Empik, Erli, Ceneo, MakeUp, Notino and Shopify by hostname, plus HTML fingerprints for Shopify, WooCommerce, PrestaShop, Magento, Shoper, IdoSell and BaseLinker.

## Funnel analytics module

Enter any of: sessions, product views, add-to-cart, checkout starts, purchases, average order value and currency (`server/services/funnel.ts`).

- Computes step rates: *Sessions → Product View → Add to Cart → Checkout → Purchase* and the overall conversion rate.
- Compares each step with baseline benchmarks (0.6 / 0.1 / 0.5 / 0.55 — rough industry medians, not guarantees).
- Identifies the **main bottleneck** (largest relative shortfall vs. benchmark) and estimates **additional purchases and revenue** if it were fixed to benchmark.
- Passes the numbers to the model, which is instructed to focus recommendations on that stage.

## Getting started

**Prerequisites:** Node.js 20+ and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
# set GEMINI_API_KEY in .env
npm run dev               # http://localhost:3000
```

| Script | Description |
| --- | --- |
| `npm run dev` | Start the Express + Vite dev server |
| `npm run build` | Production frontend build |
| `npm start` | Run in production mode |
| `npm run lint` | Type-check (`tsc --noEmit`) |
| `npm test` | Run the test suite |

### Configuration (`.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | — | **Required.** Gemini API key |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Primary model |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` | Comma-separated fallback chain |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | 10 min / 10 | Per-IP rate limit |
| `MAX_CONCURRENT_AUDITS` | 3 | Concurrent audit cap |
| `AUDIT_ACCESS_TOKEN` | unset | If set, `/api/audit` requires `Authorization: Bearer <token>` |
| `TRUST_PROXY` | 0 | Reverse-proxy hops to trust for client IP |

> **Note on `TRUST_PROXY=0`:** when deploying behind a reverse proxy (Nginx, Cloud Run, Render, …) set `TRUST_PROXY=1`. Otherwise every request appears to come from the proxy's IP and per-IP rate limiting will not work correctly.

> Never commit `.env`. It is git-ignored; only `.env.example` is tracked.

## Tests

```bash
npm test
```

**50 automated tests** (Vitest + Supertest) across 4 suites:

- `audit-api` — end-to-end API behaviour, fallbacks and error handling
- `validation` — request/input validation
- `ssrf` — SSRF protection
- `funnel` — funnel maths and bottleneck detection

## Security

- SSRF guard: blocks private/internal targets, restricts ports, caps redirects and response size.
- Strict validation of URL, context length, image count, MIME type and size.
- Per-IP rate limiting, concurrent-audit cap and optional bearer-token auth.
- Secrets live only in environment variables; the API key is never exposed to the browser.
