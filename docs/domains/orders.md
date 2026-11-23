# Orders Domain Design

> **Note on staleness:** this reads as a pre-implementation domain design and
> has drifted from `apps/api/src/modules/orders` in several ways — most
> notably tax/discounts (see "Pricing and Totals") and the domain-event
> catalog in section 7, which does not match the actual Socket.IO events
> emitted by `events.gateway.ts` (real names: `order.created`,
> `order.status_changed`, `order.payment_changed`, etc. — see
> [request-flows.md](../architecture/request-flows.md)). Multi-tenancy
> (`restaurantId`) and a discount system are also design intent, not
> confirmed-implemented; verify against the Prisma schema and
> `orders.service.ts` before relying on a field this doc names.

## 1. Domain Overview

### Purpose

The Orders domain is the central record of truth for all customer transactions in the restaurant takeaway system. It owns the complete lifecycle of every order from creation through collection, enforcing business rules, maintaining state, and coordinating with other domains to ensure accurate and reliable order processing.

### Responsibilities

- Create, track, and manage the complete lifecycle of customer orders
- Maintain order state machine and enforce valid state transitions
- Calculate order totals from items and modifiers (menu prices are the final price — see "Pricing and Totals" below for the tax/discount reality)
- Coordinate menu item validation and pricing at time of order
- Integrate with loyalty system for point accrual and redemption
- Emit domain events for order state changes to enable downstream processing
- Enforce business rules such as cancellation windows and modification restrictions
- Provide order history and status lookup capabilities

### What This Domain OWNS

- **Order Entity**: The canonical Order record with all its fields
- **Order State**: The authoritative current state of each order
- **Order Line Items**: The specific items, quantities, modifiers, and pricing within an order
- **Order Totals**: Subtotal and final total calculation (no tax or discount fields exist on the entity — see "Pricing and Totals")
- **Order Lifecycle Rules**: Valid transitions, state-based permissions, and temporal constraints
- **Domain Events**: All events originating from order creation through collection

### What This Domain Does NOT OWN

- **Menu Items**: Menu item definitions, pricing, availability, and modifier configurations (owned by Menu domain)
- **Customers**: Customer profiles, contact information, and preferences (owned by Customers domain)
- **Loyalty Accounts**: Loyalty points balances, tier status, and redemption rules (owned by Loyalty domain)
- **Restaurant Settings**: Store hours, tax rates, cancellation windows, and operational parameters (owned by Settings domain)
- **Kitchen Display**: Kitchen ticket formatting and print jobs (owned by Printer domain)
- **Customer Notifications**: SMS messages, timing, and content templates (owned by SMS domain)
- **Payments**: Payment processing, transaction records, and refund logic (owned by Payments domain)

---

## 2. Core Entity

### Order

The Order entity represents a single customer transaction. Every field is owned by the Orders domain unless otherwise noted.

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Unique identifier for the order. System-generated. |
| `customerId` | UUID | Reference to the customer who placed the order. Required. |
| `restaurantId` | UUID | The restaurant fulfilling this order. Enables multi-tenancy. |
| `status` | Enum | Current lifecycle state of the order. See Order Lifecycle section. |
| `type` | Enum | Order fulfillment type: `PICKUP` or `DINE_IN`. Delivery is a future consideration. |
| `externalReferenceId` | String | Reference to external systems. Stores the ElevenLabs conversation session ID for AI-initiated orders. Optional. |
| `specialInstructions` | Text | Free-form instructions from the customer (e.g., "extra napkins", "ring doorbell"). Max 500 characters. |
| `items` | List[OrderItem] | Line items comprising the order. Minimum one item required. |
| `subtotal` | Money | Sum of all line item prices. Calculated field. |
| `total` | Money | Final amount due. `subtotal + tax`, where `tax` defaults to zero (see "Pricing and Totals" — menu prices are the final price; there is no `taxAmount` or `discountAmount` field on the entity). |
| `loyaltyPointsEarned` | Integer | Loyalty points earned from this order. Calculated at confirmation based on Loyalty domain rules. |
| `loyaltyPointsRedeemed` | Integer | Loyalty points applied as payment. Zero if no redemption. |
| `paymentStatus` | Enum | Payment state: `PENDING`, `PAID`, `REFUNDED`. |
| `paymentMethod` | Enum | Method used: `CASH`, `CARD`, `LOYALTY_POINTS`. |
| `estimatedPickupTime` | DateTime | Customer-facing estimated time for order readiness. Set at confirmation. |
| `confirmedAt` | DateTime | Timestamp when order moved to Confirmed state. Null until confirmed. |
| `confirmedById` | UUID | Staff member who confirmed the order. Null for AI-created orders confirmed automatically. |
| `readyAt` | DateTime | Timestamp when order moved to Ready state. Null until ready. |
| `collectedAt` | DateTime | Timestamp when order was collected by customer. Null until collected. |
| `cancelledAt` | DateTime | Timestamp when order was cancelled. Null unless cancelled. |
| `cancelledById` | UUID | Staff member who cancelled the order. Null for AI-initiated cancellations. |
| `cancellationReason` | String | Human-readable reason for cancellation. Required when cancelling after confirmation. |
| `createdAt` | DateTime | Timestamp when order was created. System-generated. |
| `updatedAt` | DateTime | Timestamp of last modification. System-managed. |

### OrderItem

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Unique identifier for this line item. |
| `menuItemId` | UUID | Reference to the Menu domain's menu item definition. |
| `menuItemName` | String | Snapshot of menu item name at time of order. Protects against menu item renames affecting historical orders. |
| `quantity` | Integer | Number of units ordered. Must be positive. |
| `unitPrice` | Money | Price per unit at time of order. Snapshot from Menu domain. |
| `modifiers` | List[OrderItemModifier] | Selected modifiers for this item. |
| `modifierTotal` | Money | Sum of all modifier prices for this item. Calculated. |
| `lineTotal` | Money | `quantity * (unitPrice + modifierTotal)`. Calculated. |
| `specialInstructions` | Text | Item-specific instructions (e.g., "no onions"). Max 200 characters. |

### OrderItemModifier

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Unique identifier for this modifier selection. |
| `modifierGroupId` | UUID | Reference to the modifier group in Menu domain. |
| `modifierGroupName` | String | Snapshot of modifier group name at time of order. |
| `modifierId` | UUID | Reference to the specific modifier selected. |
| `modifierName` | String | Snapshot of modifier name at time of order. |
| `price` | Money | Price of this modifier at time of order. Snapshot. |

---

## 3. Order Lifecycle

The order follows a strict state machine. Each state has specific permissions regarding what operations are allowed.

### States

| State | Description |
|-------|-------------|
| `PENDING` | Order has been created but not yet confirmed by restaurant staff or automated rules. |
| `CONFIRMED` | Restaurant has accepted the order. Pricing is locked. Kitchen can begin preparation. |
| `PREPARING` | Kitchen has started working on the order. |
| `READY` | Order is complete and waiting for customer pickup. |
| `COLLECTED` | Customer has received the order. Terminal state. |
| `CANCELLED` | Order has been cancelled. Terminal state. |

### State Diagram

```
┌─────────┐
│ PENDING │
└────┬────┘
     │
     ├──► CONFIRMED ────► PREPARING ────► READY ────► COLLECTED
     │        │               │            │
     │        │               │            │
     │        └──► CANCELLED◄─┴────────────┘
     │
     └──────────────────► CANCELLED
```

### Valid Transitions

| From | To | Trigger | Conditions |
|------|----|---------|------------|
| `PENDING` | `CONFIRMED` | Staff confirms OR AI auto-confirms | Order has at least one item. Store is open or pre-order window is valid. |
| `PENDING` | `CANCELLED` | Customer cancels OR AI cancels | Always permitted. No constraints. |
| `CONFIRMED` | `PREPARING` | Kitchen staff starts preparation | Only staff with appropriate role can transition. |
| `CONFIRMED` | `CANCELLED` | Staff cancels | Only within the cancellation grace window defined in Settings. Reason required. |
| `PREPARING` | `READY` | Kitchen marks order complete | Only staff with appropriate role can transition. |
| `PREPARING` | `CANCELLED` | Staff cancels | Exceptional cases only (customer no-show after repeated attempts). Requires manager override and reason. |
| `READY` | `COLLECTED` | Staff confirms pickup | Customer has physically received the order. |
| `READY` | `CANCELLED` | Staff cancels | Exceptional cases only. Requires manager override and reason. |

### Invalid Transitions

| From | To | Reason |
|------|----|--------|
| `COLLECTED` | Any | Terminal state. Orders cannot be modified after collection. |
| `CANCELLED` | Any | Terminal state. Cancelled orders cannot be revived. |
| `CONFIRMED` | `PENDING` | Cannot revert to pending after confirmation. |
| `PREPARING` | `CONFIRMED` | Cannot unconfirm a preparing order. |
| `READY` | `PREPARING` | Cannot send order back to kitchen. |
| `READY` | `CONFIRMED` | Cannot revert once ready for pickup. |
| `PENDING` | `PREPARING` | Cannot start preparing unconfirmed order. |
| `PENDING` | `READY` | Cannot skip confirmation step. |

### State-Based Permissions

| Operation | PENDING | CONFIRMED | PREPARING | READY | COLLECTED | CANCELLED |
|-----------|---------|-----------|-----------|-------|-----------|-----------|
| Add item | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Remove item | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Update quantity | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Update modifiers | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Confirm order | ✓ | ✗ | ✗ | ✗ | ✗ | ✗ |
| Cancel order | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| Transition status | ✓ | ✓ | ✓ | ✓ | ✗ | ✗ |
| View order | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

---

## 4. Business Rules

### Order Creation

- Orders must be created with at least one line item.
- Orders must reference a valid, existing customer.
- Orders must reference a valid, active restaurant.
- All menu item references must exist in the Menu domain.
- All menu items must be available (not marked unavailable in Menu domain).
- Required modifiers must be selected for each item per Menu domain configuration.
- Quantity must be greater than zero for each line item.
- Special instructions must not exceed 500 characters per order or 200 characters per line item.

### Pricing and Totals

- Unit prices are snapshot from Menu domain at time of order creation.
- Modifier prices are snapshot from Menu domain at time of order creation.
- Subtotal is calculated as the sum of all line item totals.
- **Menu prices are the final price.** Tax is NOT charged by default — menu
  items already include whatever the shop needs to charge. `total` is
  computed in `OrdersService` as `subtotal + tax`, where
  `tax = subtotal * TAX_RATE` and `TAX_RATE` reads from the
  `ORDER_TAX_RATE` env var, defaulting to `0` when unset. There is no
  `taxAmount` column on the Order table (Prisma schema only has `subtotal`
  and `total`) — tax, if ever enabled via that env var, is folded straight
  into `total` and not tracked as its own field.
- There is no discount system implemented — no `discountAmount` field, no
  promotional-discount or loyalty-redemption-against-total logic in
  `OrdersService`. Loyalty point earn/redeem lives entirely in the Loyalty
  domain's own balance, not as a deduction from an order's total.
- Once an order is confirmed, all pricing is locked and cannot change.

### Modifications

- Orders can only be modified while in `PENDING` status.
- Once confirmed, an order cannot be modified (no additions, removals, or quantity changes).
- Canceling a confirmed order does not restore inventory or reverse transactions within this domain; coordination with other domains handles those side effects.

### Cancellation

- Any order in `PENDING` status can be cancelled by the customer (via AI) or staff without constraint.
- Orders in `CONFIRMED` status can only be cancelled within the cancellation grace window (configured in Settings domain, typically 2-5 minutes).
- Orders in `PREPARING` or `READY` status require manager override to cancel.
- All cancellations after confirmation require a cancellation reason.
- Cancellation records the cancelling party (staff ID or AI system reference).

### Order Confirmation

- An order cannot be confirmed with zero items.
- An order cannot be confirmed if the store is closed (unless pre-ordering for future hours is enabled in Settings).
- An order cannot be confirmed if any menu item has become unavailable since order creation.
- An order cannot be confirmed if any required modifier selections are missing.
- Confirmation timestamps the order and locks pricing.

### Status Transitions

- Status transitions must follow the valid transition matrix.
- Each transition is timestamped with the current time.
- Staff attribution is required for all transitions except those initiated by AI.

### Loyalty Integration

- Loyalty points earned are calculated at confirmation based on Loyalty domain rules.
- Loyalty points redemption is applied at confirmation if customer requests and has sufficient balance.
- Points redemption reduces the order total (not individual item prices).

### Multi-Tenancy

- All order operations are scoped to a specific restaurant.
- Customers may have orders across multiple restaurants but each order belongs to one.
- Reporting and analytics filter by restaurant context.

---

## 5. Dependencies

### Menu Domain

The Orders domain depends on Menu for:

- **Item Validation**: At order creation, Orders queries Menu to verify each `menuItemId` exists and is active.
- **Availability Check**: Orders confirms each item is marked as available before allowing order creation and again at confirmation.
- **Price Lookup**: Orders retrieves current pricing for items and modifiers at snapshot time.
- **Modifier Requirements**: Orders retrieves modifier group configurations to enforce required selections during order building.

**Interface Contract**: Orders calls Menu's public service methods. Menu never calls into Orders. Menu provides read-only access to menu data.

### Customers Domain

The Orders domain depends on Customers for:

- **Customer Validation**: Orders stores a reference to `customerId` and validates the customer exists before creating an order.
- **Contact Information**: When emitting notification events, Orders includes customer phone number obtained from Customers domain.
- **Order History**: Dashboard queries combine Orders domain records with Customers domain to display customer order history.

**Interface Contract**: Orders accepts `customerId` as a parameter and validates against Customers domain. Customers provides lookup services to Orders.

### Loyalty Domain

The Orders domain depends on Loyalty for:

- **Points Earning Calculation**: At confirmation, Orders calls Loyalty to calculate points earned based on order total and customer tier.
- **Points Redemption**: At confirmation, if customer elects to redeem loyalty points, Orders calls Loyalty to validate balance and apply redemption against order total.
- **Points Reversal**: If a confirmed order is cancelled, Orders notifies Loyalty to reverse any points earned or redeemed.

**Interface Contract**: Orders initiates calls to Loyalty at specific lifecycle points (confirmation, cancellation). Loyalty never calls into Orders.

### Settings Domain

The Orders domain depends on Settings for:

- **Tax Rate**: NOT sourced from Settings in the current implementation — it's
  a process-level `ORDER_TAX_RATE` env var read directly in `OrdersService`,
  defaulting to 0. Menu prices are the final price by design (see "Pricing
  and Totals"); this section describes what a Settings-driven tax rate would
  look like if that changes, not current behaviour.
- **Cancellation Window**: Orders enforces the configured grace period for cancellations after confirmation.
- **Store Hours**: At confirmation, Orders verifies the restaurant is open (unless pre-ordering is permitted).
- **Operating Parameters**: Any domain-specific rules such as maximum order size, minimum order value, or pre-order lead time.

**Interface Contract**: Orders pulls configuration from Settings at appropriate lifecycle points. Settings is a read-only source of truth for operational parameters.

### Printer Domain

The Orders domain depends on Printer for:

- **Kitchen Ticket Printing**: When an order is confirmed, Orders emits an event that Printer consumes to format and print kitchen tickets.
- **Reprinting**: If configured, Orders can emit reprint events when staff request a duplicate ticket.

**Interface Contract**: Orders emits domain events that Printer subscribes to. Printer handles ticket formatting logic independently.

### SMS Domain

The Orders domain depends on SMS for:

- **Status Update Notifications**: At each status transition, Orders emits an event containing the customer phone number, order ID, and new status. SMS consumes this event to send appropriate notifications.
- **Content**: Orders provides the notification payload; SMS handles message composition and delivery.

**Interface Contract**: Orders emits domain events with notification data. SMS consumes events and handles delivery, timing, and template composition.

### Payments Domain

The Orders domain depends on Payments for:

- **Payment Processing**: Orders defers actual payment collection to Payments domain. Orders records `paymentStatus` and `paymentMethod`.
- **Refund Processing**: If refunds are needed, Payments domain handles the actual refund transaction. Orders emits events for refund initiation.

**Interface Contract**: Orders creates payment records and initiates payment requests. Payments processes transactions and reports back status. Orders never handles payment instruments directly.

---

## 6. Public Service Contract

### Order Creation

Creates a new order in `PENDING` status. Validates customer existence, menu item validity, availability, and modifier requirements. Prices are snapshot from Menu domain at creation time.

### Order Retrieval

Retrieves a single order by ID with all line items, modifiers, and calculated totals. Returns order in current state.

### Public Order Tracking

**Implemented, previously undocumented.** `POST /orders/track` (`@Public()`,
rate-limited to 10 requests/60s) takes `{ orderNumber, phone }` and returns
the order, its status timeline, and receipt eligibility — but ONLY if the
phone number matches the order (`OrdersService.trackOrder(orderNumber,
phone)`). This is the one order-lookup route that bypasses the global JWT
guard entirely, since it's meant for a customer to open without logging in.
The phone match is the only access control — there's no rate-limit-per-order
or lockout beyond the global 10/60s limit, worth keeping in mind if this is
ever used somewhere brute-forceable.

### Order Listing

Retrieves a paginated list of orders with optional filters: by customer, by restaurant, by status, by date range, by order type. Supports sorting by creation date or status.

### Add Item

Adds a line item to a `PENDING` order. Validates item exists, is available, and required modifiers are selected. Recalculates order subtotal.

### Remove Item

Removes a line item from a `PENDING` order. Recalculates order subtotal. Fails if order has only one item (minimum one required).

### Update Item Quantity

Changes the quantity of a line item in a `PENDING` order. Quantity must be positive. Recalculates order subtotal.

### Update Item Modifiers

Replaces the modifiers selected for a line item in a `PENDING` order. Validates required modifiers are present. Recalculates order subtotal.

### Confirm Order

Transitions an order from `PENDING` to `CONFIRMED`. Locks all pricing. Validates store is open, items still available, and required data present. Triggers loyalty points calculation and emits events for Printer and SMS.

### Cancel Order

Transitions an order to `CANCELLED`. Enforces cancellation rules based on current state (grace window, manager override for later states). Records cancellation reason and cancelling party. Emits cancellation events for loyalty reversal and notification.

### Update Status

Transitions an order to the next valid state. Only staff with appropriate permissions can transition beyond `CONFIRMED`. Each valid transition is enforced per the state machine. Emits status change events.

### Calculate Totals

Recalculates `subtotal` and `total` for an order (`total = subtotal + tax`,
tax defaulting to zero — see "Pricing and Totals"). Called internally after
modifications.

---

## 7. Events

The Orders domain emits the following domain events. Each event is emitted at the point of the state transition or action completion.

### OrderCreated

**Emitted when**: A new order is created and saved in `PENDING` status.

**Payload**: `{ orderId, customerId, restaurantId, items[], createdAt }`

**Purpose**: Enables downstream consumers (Printer, SMS, Analytics) to react to new orders.

### OrderItemAdded

**Emitted when**: A line item is successfully added to a `PENDING` order.

**Payload**: `{ orderId, itemId, menuItemId, quantity, modifiers[], lineTotal }`

### OrderItemRemoved

**Emitted when**: A line item is successfully removed from a `PENDING` order.

**Payload**: `{ orderId, itemId, menuItemId }`

### OrderItemQuantityChanged

**Emitted when**: The quantity of a line item is updated in a `PENDING` order.


**Payload**: `{ orderId, itemId, oldQuantity, newQuantity, lineTotal }`

### OrderConfirmed

**Emitted when**: An order transitions from `PENDING` to `CONFIRMED`.


**Payload**: `{ orderId, confirmedAt, estimatedPickupTime, confirmedById, subtotal, total }`


**Purpose**: Triggers kitchen ticket printing, loyalty points calculation, and customer notification.

### OrderCancelled

**Emitted when**: An order transitions to `CANCELLED` from any non-terminal state.

**Payload**: `{ orderId, cancelledAt, cancelledById, cancellationReason, orderWasConfirmed, refundRequired }`


**Purpose**: Enables loyalty points reversal, refund initiation, and customer notification.

### OrderStatusChanged

**Emitted when**: An order transitions between any two non-terminal states (`CONFIRMED` → `PREPARING`, `PREPARING` → `READY`, `READY` → `COLLECTED`).

**Payload**: `{ orderId, oldStatus, newStatus, transitionedAt }`

**Purpose**: Enables real-time dashboard updates, kitchen display integration, and customer notifications.


### OrderReady

**Emitted when**: An order transitions to `READY`.

**Payload**: `{ orderId, readyAt }`

**Purpose**: Triggers customer notification (e.g., SMS or WhatsApp) that order is ready for pickup.

### OrderCollected

**Emitted when**: An order transitions to `COLLECTED`.

**Payload**: `{ orderId, collectedAt }`

**Purpose**: Marks the order as complete for analytics, triggers loyalty points accrual, and closes the order lifecycle.

### OrderTotalCalculated

**Emitted when**: Order totals are recalculated due to item modifications.

**Payload**: `{ orderId, subtotal, total }`

**Purpose**: Enables AI to quote accurate prices during order building.

---

## 8. Validation Rules

All validation rules are enforced at the boundary of the Orders domain. Rules are checked before any state transition or mutation is applied.

### Identity and References

- `customerId` must reference an existing, active customer in the Customers domain.
- `restaurantId` must reference an existing, active restaurant.
- `menuItemId` in any `OrderItem` must reference an existing menu item in the Menu domain.
- `modifierId` in any `OrderItemModifier` must reference an existing modifier in the Menu domain.
- `modifierGroupId` must reference an existing modifier group in the Menu domain.


### Order Composition

- An order must contain at least one `OrderItem`.
- `quantity` on each `OrderItem` must be a positive integer (minimum 1).
- All menu items referenced in the order must have `isAvailable` set to `true` in the Menu domain at both creation time and confirmation time.
- Required modifier groups (as configured in Menu domain) must have at least one modifier selected before order can be confirmed.
- Optional modifier groups may have zero selections.

### Pricing

- `unitPrice` on `OrderItem` must match the current price in Menu domain at snapshot time.
- `price` on `OrderItemModifier` must match the current modifier price in Menu domain at snapshot time.
- `subtotal` must equal the sum of all `(unitPrice + sum(modifierPrices)) * quantity` across all items.
- `total` must equal `subtotal + tax`, where `tax = subtotal * TAX_RATE` and
  `TAX_RATE` is the `ORDER_TAX_RATE` env var (default `0`) — NOT a per-restaurant
  Settings value, and there is no `taxAmount` or `discountAmount` field to
  validate independently.
- All monetary values must be non-negative.

### Text and Length Constraints

- `specialInstructions` on the order must not exceed 500 characters.
- `specialInstructions` on each `OrderItem` must not exceed 200 characters.
- `cancellationReason` is required when cancelling an order that has been confirmed (status `CONFIRMED` or later).

### Temporal and Operational Constraints

- Orders can only be confirmed when the restaurant is open (unless pre-ordering is enabled in Settings domain).
- Orders can only be confirmed within the pre-order window if the restaurant is currently closed (configured lead time in Settings domain).
- Cancellation after confirmation is only permitted within the cancellation grace window defined in Settings domain.
- Cancellation after confirmation beyond the grace window requires manager override and a cancellation reason.

### State-Based Constraints

- All field-level validations apply regardless of state.
- Modification operations (add item, remove item, update quantity, update modifiers) are only permitted when order status is `PENDING`.
- `confirmOrder` can only be called when status is `PENDING`.
- `cancelOrder` can be called on any non-terminal order (`PENDING`, `CONFIRMED`, `PREPARING`, `READY`).
- `updateStatus` transitions must follow the valid transition matrix (see Order Lifecycle).

---

## 9. Future Considerations

The following features are intentionally deferred from this domain design. They represent natural extensions but are out of scope for the initial implementation.

### Scheduled Orders (Pre-Orders)

Allow customers to place orders for future pickup times. The order is created in `PENDING` status but is not confirmable until the scheduled time approaches. Requires scheduling logic, reminder notifications, and potential inventory pre-reservation.

### Delivery

Introduce a `DELIVERY` order type with delivery address collection, driver assignment, delivery status tracking, and delivery fee calculation. Delivery introduces complexity around driver logistics, real-time tracking, and delivery-specific cancellation rules.

### Refunds

Implement a formal refund flow for fully or partially refunded orders. Requires tracking refund amounts, reasons, approval workflows, and integration with the Payments domain for actual fund movement.

### Split Payments

Allow a single order to be paid using multiple payment methods (e.g., partly cash, partly card, partly loyalty points). Requires payment allocation logic, receipt splitting, and potential partial refund scenarios.

### Multiple Stores / Multi-Tenant Operations

Support franchise or multi-location scenarios where a single order might involve inventory or preparation across multiple restaurants. Currently each order is tied to one `restaurantId`. Future designs may need to handle split fulfillment or cross-store transfers.

### Order Modifications After Confirmation

Allow limited modifications (e.g., add items, remove items) to orders in `CONFIRMED` status before kitchen begins preparation. This would require a new `MODIFYING` intermediate state and time-based rules for when modifications close.

### Partial Cancellations

Allow individual line items to be cancelled without cancelling the entire order. Requires recalculation of totals, tax adjustments, and pro-rata refund logic if payment has already been captured.

### Reordering from History

Allow customers to replay a previous order as a new order. Handles menu item availability changes and price updates gracefully since prices are snapshot at creation time.

### Table and Dine-In Management

Extend `DINE_IN` order type to include table assignment, server association, course pacing, and split-by-course printing. Currently designed but not implemented.


### Kitchen Display Integration Enhancements

Bidirectional communication with kitchen display systems: order updates from KDS (e.g., item completion), re-routing orders to different prep stations, and priority/bumping logic.

### Reporting and Revenue Analytics

Build reporting aggregates (hourly/daily/weekly revenue, average order value, item popularity) within the Orders domain or a future Analytics domain that reads from Orders events.