# TODO

Outstanding work, roughly in the order it should be done. Items marked
**BLOCKED** need information or access that isn't in the repo.

---

## Blocked on the shop

### Menu data is complete — 17 groups, 86 options

All modifier groups now have real options. Nothing is blocked on the shop for
the menu.

**One discrepancy, decided in favour of the written answer.** The shop said
"600 mL same as 1.25L". Screenshots of their own live ordering system showed a
different, longer list — Diet Coke, Coke Vanilla, Coke Zero Vanilla and Fanta
Raspberry, and no Sprite Lemon. Their written answer was chosen.

If a caller asks for a Diet Coke or a Coke Vanilla in a 600mL, the agent will
say it is not available. Worth a screenshot check if that starts happening.

The can and 1.25L lists are also only as stated verbally, not verified against
their system.

Their system also shows a required "Sauce — choose 1" on the gyros meals
(Tzatziki, BBQ, Sweet Chilli, Tomato, Hot Chilli, Mayo). Added as Gyros Sauce
and attached to all three Gyros Meals items. This answers "any one sauce free" —
the paid extra is already covered by `Extra sauce (on item)` at $0.70.

Healthy Pack vs Salad Pack differ only in that Salad Pack includes chips. Both
already exist correctly.

### Item images
All 127 items imported with no `imageUrl`, so the dashboard shows a "No image"
placeholder. Needs photos, or a decision to run without them.

---

## Security — live exposure right now

1. **`JWT_EXPIRES_IN=7d` in Dokploy** — set `15m` or delete the variable. The
   code defaults to 15m; the env var is overriding it, so access tokens still
   live a week and cannot be revoked.
2. **`password123` on the admin account** has been shared in a chat transcript. Rotate it and any default seeded passwords (`admin@example.com` / `staff@example.com` / `test@test.com`).
3. **Public MCP endpoint authentication.** Every order tool — place, look up, cancel — must require a secret (`MCP_AUTH_MODE=audit` -> verify SSE POST leg carries credential -> then `enforce`).
4. **`JWT_SECRET` has a default** that is a literal string in this public repo.
   Set a real one (`openssl rand -hex 32`).
5. **Confirm `NODE_ENV=production`** on the API. Without it the CORS check
   fails open and allows every origin, and Swagger is exposed at `/api/v1/docs`.

## Twilio — not set up at all

There is **no Twilio account configured**. `apps/api/.env` holds:

```
TWILIO_ACCOUNT_SID    (empty)
TWILIO_AUTH_TOKEN     (empty)
TWILIO_PHONE_NUMBER   +15005550006
```

`+15005550006` is Twilio's published **magic test number** — it always returns a
canned result under test credentials, cannot be texted by a customer, and cannot
receive STOP. It is a placeholder, not a number anyone owns.

Nothing breaks in the meantime. `sendOrderConfirmation` checks for a SID, finds
none, returns `twilio_not_configured` and skips. **Orders still succeed** — that
guard is deliberate. The cost is no confirmation texts and no working opt-out.

To turn it on:

6. **Buy a number.** Twilio console → Phone Numbers → Buy a number → filter to
   **Australia**, **SMS capable**. An AU mobile (`+61 4…`) is the right pick:
   customers reply STOP to it, and AU carriers treat local numbers better than
   international senders.
7. **Copy the LIVE credentials**, not the test ones. Twilio shows both, and test
   credentials only work with magic numbers like the one currently in the file —
   which is very likely how it got there. Set all three in Dokploy on the API.
8. **Point the webhook** at the number: Messaging → "A message comes in" →
   `https://<your-api-domain>/api/v1/sms/inbound`, method **HTTP POST**.

   Without this, Twilio suppresses STOP on its own side but our database never
   learns, so the dashboard keeps showing opted-out customers as reachable and
   sends vanish with no error to look at.
9. **Verify:** text STOP to the number, expect the unsubscribe reply, confirm
   the customer shows as opted out in Customers & SMS. Then text START to undo.

## Deploy-time

10. **Printer IP** in Settings, then `POST /printing/test` to verify before
    relying on it. The test now genuinely fails when the printer is unreachable.
11. **`apps/api/.env` is a local dev file, not a source of truth.** `JWT_SECRET`
    is 23 characters starting "ch" (almost certainly "change-me…"), `NODE_ENV`
    is `development`, and `DATABASE_URL` / `REDIS_URL` are too short to be the
    RDS and production Redis endpoints. Do not copy this file to production —
    set the values in Dokploy directly.

## Not built, currently disabled in the UI

Each of these had a button that claimed success while doing nothing. Rather than
fake it, the UI now says so. Building any of them is a real feature.

- **Promo codes** — no table, no endpoints, nothing applies a discount to an
  order total. Tab hidden in Settings.
- **Notification preferences** — email alerts and sound settings are not wired
  to anything; nothing fires when an order arrives.
- **Customer ordering portal** (`/customer`) — a complete ordering UI that
  writes orders to browser memory and tells the customer they succeeded.
  Unlinked, but an unlinked route is still reachable, so it now 404s unless
  `NEXT_PUBLIC_ENABLE_CUSTOMER_PORTAL=true`. To finish: swap addOrder() for
  orderService.createOrder(), drop the promo logic, decide on payment.

## Quality

12. **Login rate limiter is a per-process `Map`** — two API replicas means 10
    attempts/minute instead of 5, and it resets on every deploy. Move to Redis
    before scaling past one instance.
13. **No database backups** configured anywhere, and there are now real orders.
14. **No error tracking** — issues are found by reading container logs by hand,
    which is how a stale image went unnoticed for two days.
15. **No tests** for dashboard, kitchen, loyalty, settings, or events/websockets.
16. **`prepTime`, `currentStock`, `popular`, `recommended`** in
    `apps/dashboard/lib/adapters.ts` are invented values with no database
    backing, in the same style as the SKU and stock image that were removed.
