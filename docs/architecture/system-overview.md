# System Overview

## What We Are Building

An AI-powered restaurant phone ordering system. Customers call the restaurant. An ElevenLabs Conversational AI agent answers, takes the order, and communicates with this backend through HTTP tool calls. Restaurant staff manage operations through a Next.js dashboard.

---

## Consumers

| Consumer | Protocol | Interface | Purpose |
|---|---|---|---|
| **Dashboard (Staff)** | REST API | JSON REST | Manages orders, menu, customers, loyalty, settings |
| **ElevenLabs Voice Agent** | MCP (Streamable HTTP / SSE) → `apps/mcp` → REST | JSON tool calls | Places orders, looks up menu, manages cart, over the phone |
| **Future: WhatsApp** | Webhook | JSON | Additional ordering channel |
| **Future: Walk-ins** | POS Terminal | REST | In-person ordering |

There is no separate `ai`/`AI Tool API` module or route namespace in `apps/api`
— the voice agent's traffic all goes through `apps/mcp`, which is a normal
authenticated client of the same REST routes the dashboard uses. See
[consumers.md](./consumers.md) for the real auth model, including a defined-
but-unused `AiApiKeyGuard`.

---

## System Architecture

```
                    ┌─────────────────────────────────────────────┐
                    │              Monorepo                       │
                    │                                              │
                    │  apps/                                       │
                    │  ├── dashboard/  (Next.js React)            │
                    │  ├── api/        (NestJS)                    │
                    │  └── mcp/        (MCP Server)                │
                    │                                              │
                    │  packages/                                   │
                    │  ├── core/      (Shared utilities)          │
                    │  ├── types/     (Shared TS types)           │
                    │  ├── config/    (App configuration)         │
                    │  ├── ui/        (Shared UI components)      │
                    │  ├── shared/    (Other shared code)         │
                    │  ├── eslint/    (Shared linting rules)      │
                    │  └── tsconfig/   (Shared TS configs)         │
                    └─────────────────────────────────────────────┘
                                            │
                    ┌───────────────────────┼───────────────────────┐
                    │                                               │
                    ▼                                               ▼
             ┌─────────────┐                              ┌──────────────────┐
             │  Dashboard  │                              │  ElevenLabs agent │
             │  (Staff)    │                              │  → apps/mcp       │
             │ REST API    │                              │  (Streamable HTTP │
             │             │                              │   / SSE, own JWT) │
             └─────────────┘                              └──────────────────┘
                    │                                               │
                    └───────────────────────┬───────────────────────┘
                                            ▼
                        ┌─────────────────────────────────┐
                        │         NestJS Backend           │
                        │                                  │
                        │  modules/                        │
                        │  ├── auth/      (domain)          │
                        │  ├── orders/    (domain)           │
                        │  ├── menu/      (domain)           │
                        │  ├── customers/ (domain)           │
                        │  ├── loyalty/   (domain)           │
                        │  ├── metrics/   (domain — dashboard stats, z-report) │
                        │  ├── kitchen/   (domain)           │
                        │  ├── printing/  (domain)           │
                        │  ├── sms/       (domain)           │
                        │  ├── settings/  (domain)           │
                        │  ├── events/    (order SSE events) │
                        │  └── health/    (infra)             │
                        │                                  │
                        │  infrastructure/                 │
                        │  ├── database/  (Prisma)          │
                        │  ├── redis/                      │
                        │  ├── queue/     (BullMQ)          │
                        │  └── socket/    (Socket.IO)       │
                        └─────────────────────────────────┘
                                            │
                    ┌───────────────────────┼───────────────────────┐
                    │                       │                       │
                    ▼                       ▼                       ▼
            ┌─────────────┐          ┌─────────────┐          ┌─────────────┐
            │ PostgreSQL  │          │    Redis   │          │   Twilio    │
            │  (Prisma)  │          │  (BullMQ)  │          │   (SMS)     │
            └─────────────┘          └─────────────┘          └─────────────┘
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | Next.js 16, React 19, TypeScript, Tailwind CSS, Zustand, Recharts |
| **Backend** | NestJS 11, TypeScript, Prisma 6, PostgreSQL |
| **Queue** | BullMQ, Redis |
| **Real-time** | Socket.IO |
| **Auth** | JWT (global `APP_GUARD`, `@Public()` per-route opt-out) for every consumer, including the voice agent's service account |
| **AI Integration** | ElevenLabs Conversational AI, `@modelcontextprotocol/sdk` (in `apps/mcp`) |
| **Build** | Turborepo, pnpm workspaces |
| **Container** | Docker, docker-compose |

---

## Design Principles

1. **Domain-first** — Business logic lives in domain modules, not in controllers or HTTP handlers
2. **Consumer-agnostic** — The same domain services power the dashboard, the voice agent (via `apps/mcp`), and future channels (WhatsApp, walk-ins)
3. **Database reflects domain** — Prisma schema is derived from domain design, not the other way around
4. **The voice agent is a consumer, not a special case** — `apps/mcp` owns zero business logic; it translates MCP tool calls into calls against the SAME domain services and routes every other consumer uses
5. **Modular monolith** — All modules live in one NestJS app; scale to microservices only when genuinely needed

---

## Module Inventory

Reflects `apps/api/src/modules` — there is no `ai` or `analytics` module.

| Module | Role | Type |
|---|---|---|
| `auth` | Login, refresh, JWT issuance | Domain |
| `orders` | Order lifecycle management, public tracking (`POST /orders/track`) | Domain |
| `menu` | Menu items, categories, modifiers, availability | Domain |
| `customers` | Customer profiles, order history, SMS lookup/audience | Domain |
| `loyalty` | Points, tiers, reward redemption | Domain |
| `metrics` | Dashboard stats, `z-report`, revenue trend — the "analytics" this system has | Domain |
| `kitchen` | Kitchen display order flow (start/ready/complete) | Domain |
| `printing` | Receipt printer config, reprint, failure list | Domain |
| `sms` | Twilio inbound/outbound SMS | Domain |
| `settings` | Restaurant configuration | Domain |
| `events` | Order SSE event stream (`GET /orders/:id/events`) | Domain |
| `health` | Health check endpoint (`@Public()`) | Infrastructure |

Infrastructure modules (shared, under `src/infrastructure`):
- `database` — Prisma client singleton
- `redis` — Redis client
- `queue` — BullMQ job queues
- `socket` — Socket.IO real-time events