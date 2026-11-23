# API Consumers

The API (`apps/api`) has ONE HTTP surface, guarded globally by `JwtAuthGuard`
(registered as `APP_GUARD` in `app.module.ts`) with per-route `@Public()`
opt-outs. There is no separate `/ai/*` or `/dashboard/*` route namespace —
every consumer calls the same flat controller routes (`/orders`, `/menu`,
`/customers`, `/loyalty`, `/settings`, `/metrics`, `/kitchen`, `/printing`,
`/sms`, `/auth`, `/health`). See each controller under `apps/api/src/modules`
for its exact route list — this doc intentionally doesn't re-list every
method/path, since that's what went stale here before.

## Consumer 1: Dashboard (Staff)

**Who:** Restaurant staff (front-of-house, kitchen, managers)

**Interface:** REST API via Next.js SSR + client-side fetch

**Auth:** JWT Bearer token. Login is `POST /auth/login` (`@Public()`); so are
`POST /auth/refresh` and `POST /auth/logout`. Every other route needs the
bearer token unless individually marked `@Public()`.

**Purpose:** Manage orders, menu, customers, loyalty, settings; kitchen
display (`/kitchen/*`), receipt printing (`/printing/*`), and the closest
thing to "analytics" — `/metrics` (dashboard stats, `z-report`,
`revenue-trend`). There is no `analytics` module; that's `/metrics`.

## Consumer 2: ElevenLabs Voice Agent (via the MCP server)

**Who:** The ElevenLabs Conversational AI agent for the restaurant's phone line.

**Interface:** ElevenLabs never calls this API directly. It talks MCP
(Streamable HTTP / SSE) to `apps/mcp`, which is itself a normal authenticated
HTTP client of THIS api — same routes as the dashboard, no AI-specific
namespace. See `apps/mcp/README.md` for the MCP tool list and
`apps/mcp/src/tools/index.ts` for what each tool actually calls.

**Auth:** `apps/mcp` authenticates as its own service account via
`POST /auth/login` and holds a JWT like any other client (see
`apps/mcp/src/auth`). It does NOT use a distinct AI API key header in
practice.

**Known dead code:** `src/common/guards/ai-api-key.guard.ts` defines an
`AiApiKeyGuard` that validates an `X-AI-API-Key` header, but it is not
attached to any route or module (`@UseGuards(AiApiKeyGuard)` does not appear
anywhere in `src/modules`) — grepped repo-wide to confirm. If an AI-specific
auth boundary is wanted, this guard exists but currently does nothing;
today the only enforcement on MCP traffic is the same global `JwtAuthGuard`
every other client goes through.

---

## Consumer 3: Future — WhatsApp Integration

**Interface:** WhatsApp Webhook → REST

**Auth:** WhatsApp Verify token

**Purpose:** Order via WhatsApp messaging

> Not implemented yet. Design allows for this consumer to be added without touching domain logic.

---

## Consumer 4: Future — POS Walk-in Terminal

**Interface:** REST API (internal network)

**Auth:** Staff PIN or device token

**Purpose:** In-person counter ordering

> Not implemented yet. Would reuse existing domain services. Note: `POST /orders`
> already accepts a plain `CreateOrderDto` with no channel restriction, so a
> walk-in terminal may need less new backend work than this section implies —
> check `orders.controller.ts` before assuming a new endpoint is needed.

---

## Auth Matrix

| Consumer | Auth Method | Granularity |
|---|---|---|
| Dashboard (Staff) | JWT Bearer (`POST /auth/login`) | User-level |
| ElevenLabs Agent (via `apps/mcp`) | JWT Bearer, service account | System-level (one account for the agent) |
| Future: WhatsApp | WhatsApp verify token | Webhook-level |
| Future: POS | Device token | Terminal-level |

`AiApiKeyGuard` is not in this matrix because nothing currently uses it — see
"Known dead code" above.
