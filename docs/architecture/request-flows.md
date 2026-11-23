# Request Flows

## Flow 1: Phone Order (ElevenLabs Voice Agent)

The agent never calls this API directly — it calls MCP tools on `apps/mcp`,
which is itself an authenticated REST client of this API. Tool names and
routes below match the real code (`apps/mcp/src/tools/index.ts`,
`apps/api/src/modules/*`), not an `/ai/*` namespace, which doesn't exist.

```
Customer
  │  Calls restaurant phone
  ▼
ElevenLabs Agent
  │  MCP tool call: get_store_status → start_order
  ▼
apps/mcp (MCP server)
  │  HTTP GET /settings, then GET /menu (as its own JWT-authenticated
  │  service account — same auth every other client uses)
  ▼
apps/api  →  Domain Services (SettingsService, MenuService)
  │
  │  Caller names a dish → MCP tool: search_menu (GET /menu, filtered
  │  client-side in apps/mcp — there is no /menu/search route)
  │  Caller adds it → MCP tool: add_to_cart
  ▼
apps/mcp session store (in-memory/Redis cart per conversationId —
NOT a call to any /cart/* route; the cart lives in the MCP server's own
session layer until checkout)
  │
  │  Caller confirms → MCP tool: checkout
  ▼
POST /orders  (apps/api, OrdersController.create)
  │
  ├─▶ PrintingService.queueOrderTicket(orderId)  — own worker (PrintingWorker),
  │     NOT the generic BullMQ QueueService (see "Async Processing" below)
  ├─▶ SmsService — order confirmation text
  ▼
Socket.IO (events.gateway.ts)
  │  server.emit("order.created", order)
  │  server.to("dashboard").emit("dashboard.order_new", order)
  │  server.to("kds").emit("kds.order_new", order)
  ▼
Dashboard / Kitchen display receive the new order in real time
```

Loyalty points for a phone order are credited the same way as any other
order — `OrdersService` calls `LoyaltyService.processOrderCompletion()` when
the order is marked paid/completed, not as a separate AI-specific step.

---

## Flow 2: Dashboard Order Management

```
Staff opens Dashboard
  │  GET /orders (filters: status, date range, order type)
  ▼
OrdersController.findAll() → OrdersService.findAll(filters)
  │  Prisma query
  ▼
PostgreSQL
  │
  ▼
Dashboard receives JSON response
  │  Staff updates order status
  │  PATCH /orders/:id/status
  ▼
OrdersService.updateStatus(id, status)
  │  Prisma update
  ▼
Socket.IO (events.gateway.ts)
  │  server.emit("order.status_changed", payload)
  │  server.to("dashboard").emit("dashboard.order_updated", payload)
  │  server.to("kds").emit("kds.order_updated", payload)
```

---

## Flow 3: Menu Item Update (Dashboard)

```
Staff edits menu item in Dashboard
  │  PATCH /menu/items/:id
  │  Body: { price, isAvailable, description, ... }
  ▼
MenuService.updateItem(id, dto)
  │  Updates item in PostgreSQL
  ▼
Socket.IO (events.gateway.ts)
  │  server.emit("menu.changed", { reason, at })
  │  server.to("dashboard").emit("dashboard.menu_updated", { reason })
```

`menu.changed` is also what invalidates `apps/mcp`'s menu cache
(`backendCache.invalidate("menu")` — see `apps/mcp/src/tools/index.ts`), so a
sold-out item stops being offered on the next call within moments, not after
the cache TTL expires.

---

## Flow 4: Loyalty Redemption

```
Customer asks the voice agent (or dashboard staff) to redeem a reward
  │  GET /loyalty/:customerId
  ▼
LoyaltyController → LoyaltyService
  │  Returns points, tier, transaction history
  │
  │  Confirmed → POST /loyalty/redeem
  │  Body: { customerId, ruleId, ... }
  ▼
LoyaltyService.redeem(...)
  │  Validates points, deducts, records the redemption
  ▼
PostgreSQL
```

---

## Async Processing

There is no active BullMQ pipeline. `src/infrastructure/queue/queue.service.ts`
wraps a generic `Queue`/`enqueue()`, but grepping the modules for callers of
it turns up none — it's defined and never used. The things the old version
of this doc described as BullMQ jobs are actually handled differently:

| Work | Real mechanism |
|---|---|
| Print kitchen ticket | `PrintingService.queueOrderTicket()` + `PrintingWorker` (its own polling worker, not the shared `QueueService`) |
| Order confirmation SMS | `SmsService`, called directly from `OrdersService` |
| Loyalty point/tier update | `LoyaltyService.processOrderCompletion()`, called directly from `OrdersService` inside the same transaction as the order update |
| Marketing SMS blast | `POST /customers/sms/send-bulk` (`CustomersController`) — synchronous call, not a queued job |

If a real background queue is wanted later, `QueueService` is the wiring
that's already there — nothing currently depends on removing or changing it.

---

## Real-time Events (Socket.IO)

Two emitters exist: `events.gateway.ts` (order/menu/settings domain events,
listed below) and `socket.service.ts` (a generic `emit(event, data)` to the
`"dashboard"` room, used for ad hoc broadcasts). Event names from
`events.gateway.ts`:

| Event | Rooms | Trigger |
|---|---|---|
| `order.created` | broadcast + `kds` (`kds.order_new`) + `dashboard` (`dashboard.order_new`) | New order placed |
| `order.status_changed` | broadcast + `kds` (`kds.order_updated`) + `dashboard` (`dashboard.order_updated`) | Status change |
| `order.payment_changed` | broadcast + `dashboard` (`dashboard.payment_updated`) | Payment status change |
| `menu.changed` | broadcast + `dashboard` (`dashboard.menu_updated`) | Menu item/category/modifier changed — also invalidates `apps/mcp`'s menu cache |
| `settings.changed` | broadcast + `dashboard` (`dashboard.settings_updated`) | Store settings changed — also invalidates `apps/mcp`'s settings cache |
