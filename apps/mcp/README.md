# MCP Server

Model Context Protocol server exposing restaurant ordering operations to the
restaurant's ElevenLabs voice agent (and any other MCP client).

## Overview

This server exposes restaurant operations as MCP tools that can be called by
AI agents (e.g., ElevenLabs Conversational AI). It talks to the REST API
(`apps/api`) on the caller's behalf and adds voice-specific behaviour on top
— session/cart state per call, store-open gating, structured errors the
agent can turn into a spoken question, and so on.

## Available Tools

Defined in `src/tools/index.ts`.

| Tool | Description |
|------|-------------|
| `get_store_status` | Whether the store is open and accepting orders |
| `start_order` | Opens a voice-call session; returns menu category names |
| `search_menu` | Search menu items by keyword, dish name, or category |
| `add_to_cart` | Add an item (with any required choices) to the session cart |
| `update_cart` | Change an item's quantity (0 removes it) |
| `remove_from_cart` | Remove a cart line |
| `view_cart` | Read back the current cart and subtotal |
| `set_order_notes` | Attach kitchen notes to the order |
| `lookup_customer` | Look up a customer by phone |
| `create_customer` | Create a customer profile (requires explicit consent) |
| `checkout` | Place the order from the session cart |
| `get_order_status` | Look up an order by number or phone |
| `cancel_order` | Cancel an order |
| `transfer_to_human` | Hand the caller off to the operator's phone number |

## Development

```bash
# Start MCP server
pnpm dev
```

## Connecting to ElevenLabs

The server speaks MCP over HTTP: Streamable HTTP at `/mcp` and SSE at `/sse`
(both express routes in `src/server.ts`), which is what ElevenLabs is
configured to hit — see `scripts/provision-agent.ts` for the checked-in agent
config, including the MCP server URL and binding.

A stdio transport also exists for local/CLI use — set `MCP_TRANSPORT=stdio` to
use it instead of starting the HTTP server.

## Architecture

```
apps/mcp/
├── src/
│   ├── auth/            # backend JWT auth for outbound API calls
│   ├── clients/         # REST client + socket (menu/settings change events)
│   ├── config/
│   ├── prompts/         # MCP prompt resources (distinct from prompts/ below)
│   ├── resources/       # MCP resources (menu, settings)
│   ├── session/         # per-call cart/session store
│   ├── tools/           # the MCP tool definitions (index.ts) — the real API
│   ├── utils/
│   ├── server.ts        # express app, transport wiring (HTTP/SSE/stdio)
│   └── index.ts         # entry point — starts RestaurantOSMCPServer
├── prompts/              # the agent's system prompt + knowledge base (voice-cashier.md)
├── scripts/              # provision-agent(-tests).ts — manage the ElevenLabs
│                         # agent/tests from version control instead of the dashboard
├── package.json
└── tsconfig.json
```

The MCP server acts as a bridge between AI agents and the REST API
(`apps/api`). It translates MCP tool calls into HTTP requests against the
API's normal (not AI-specific) endpoints, authenticated as its own service
account.
