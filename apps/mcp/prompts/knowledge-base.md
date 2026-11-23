# Store Facts (White-Label Template)

Store facts template for the voice ordering agent. Replace the placeholder details below with each restaurant's verified address, delivery zones, and contact channels. Facts only: if something is not listed here, state it is not known rather than guessing.

## WHAT THIS DOCUMENT IS NOT

This document contains **no menu, no dish names, and no prices**, deliberately.

The live menu comes from the `start_order` and `search_menu` tools and nowhere else. A menu written down here would go stale the moment an item sold out. If a caller asks what is available, use the tools. Never answer a menu question from this document.

Same for anything that changes: order status, loyalty point balances, prep times, and whether the store is open right now all come from tools.

## Business

- Name: [Restaurant Name]
- Address: [Street Address]
- Phone: [Support Phone]
- Cuisine: [Cuisine Description]

## Opening hours — NOT KNOWN

Use the `get_store_status` tool for current open status and today's trading hours. If a caller asks for hours that are not returned, offer the store's direct phone number.

## Phone orders

Phone orders are configured for pickup unless otherwise specified by store policy.

## Loyalty

Customers earn credits with every order. The **balance** is per-customer and comes from `lookup_customer`. If that tool returns null for points, say you cannot pull their balance up right now — never say "zero", because null means unknown.
