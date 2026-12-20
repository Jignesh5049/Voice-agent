# Restaurant Operations Platform Monorepo

White-label hospitality & AI-powered restaurant phone ordering platform monorepo.

## Apps

- **dashboard** — Next.js React dashboard for restaurant staff
- **[mobile-admin](mobile-admin/README.md)** — Standalone bare React Native staff console for Android and iOS (separate npm install).
- **api** — NestJS backend API. No separate "AI Tool API" — the voice agent (via `apps/mcp`) calls the same routes the dashboard does.
- **mcp** — Model Context Protocol server exposing ordering tools to the ElevenLabs voice agent; a fully built server (auth, sessions, tools, metrics), not a placeholder. See `apps/mcp/README.md`.

## Packages

- **core** — Shared constants, env helpers, utilities
- **shared** — Cross-app utilities
- **types** — Shared TypeScript types
- **config** — Shared configuration utilities
- **ui** — Shared UI components
- **eslint** — Shared ESLint configuration
- **tsconfig** — Shared TypeScript configuration

## Stack

- **Turborepo** — Build orchestration
- **pnpm** — Package manager (workspaces)
- **Next.js** — Dashboard frontend
- **NestJS** — Backend API
- **Prisma** — Database ORM
- **Redis + BullMQ** — Queue infrastructure
- **Socket.IO** — Real-time communication
- **ElevenLabs** — AI voice agent

## Getting Started

```bash
# Install dependencies
pnpm install

# Start dashboard in development
pnpm dev:dashboard

# Start API in development
pnpm dev:api

# Start MCP server in development
pnpm dev:mcp

# Build all apps
pnpm build
```

## Project Structure

```text
apps/
  dashboard/  — Next.js dashboard
  api/        — NestJS REST API (same routes for staff dashboard and the voice agent)
  mcp/        — MCP server for the ElevenLabs voice agent
packages/
  core/       — Shared constants, env helpers, utilities
  shared/     — Cross-app utilities
  types/      — Shared TypeScript types
  config/     — Shared config utilities
  ui/         — Shared UI components
  eslint/     — Shared ESLint rules
  tsconfig/   — Shared TypeScript base configs
```

## Documentation

See `/docs` for architecture decision records and API specifications.
