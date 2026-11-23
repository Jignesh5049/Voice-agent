import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const DATABASE_URL = "postgresql://postgres:password@127.0.0.1:5432/yc_dashboard";
const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://127.0.0.1:${PORT}/v1/api`;
const VALID_EMAIL = "test@test.com";
const VALID_PASSWORD = "password123";

process.env.DATABASE_URL = DATABASE_URL;

let prisma;
const tempDir = await mkdtemp(path.join(os.tmpdir(), "restaurant-api-e2e-"));
const logPath = path.join(tempDir, "server.log");
const logStream = createWriteStream(logPath, { flags: "a" });
let server;

function logStep(step) {
  process.stdout.write(`=== ${step} ===\n`);
}

async function cleanupDb() {
  if (!prisma) {
    prisma = new PrismaClient();
  }
  await prisma.orderItemModifier.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.orderEvent.deleteMany();
  await prisma.loyaltyTransaction.deleteMany();
  await prisma.loyaltyAccount.deleteMany();
  await prisma.order.deleteMany();
  await prisma.menuItemModifierGroup.deleteMany();
  await prisma.modifier.deleteMany();
  await prisma.modifierGroup.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.restaurant.deleteMany();
  await prisma.user.deleteMany();
}

async function ensureSchema() {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    const result = spawnSync(
      process.platform === "win32" ? "cmd.exe" : "pnpm",
      process.platform === "win32" ? ["/d", "/s", "/c", "pnpm db:push"] : ["db:push"],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL,
        },
        encoding: "utf8",
      },
    );

    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);

    if (result.status === 0) {
      return;
    }

    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    if (!/P1001|Can't reach database server/i.test(output)) {
      throw new Error(`Prisma schema push failed${result.error ? `: ${result.error.message}` : ""}`);
    }

    if (attempt === 30) {
      throw new Error("Prisma schema push timed out while waiting for the database to become ready");
    }

    await delay(1000);
  }
}

async function seedDb() {
  await ensureSchema();
  await cleanupDb();
  if (!prisma) {
    prisma = new PrismaClient();
  }
  const passwordHash = await bcrypt.hash(VALID_PASSWORD, 10);
  await prisma.user.create({
    data: {
      email: VALID_EMAIL,
      passwordHash,
      role: "staff",
    },
  });
  await prisma.restaurant.create({
    data: { name: "Demo Restaurant" },
  });
}

async function startServer() {
  server = spawn(process.execPath, ["dist/main"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_URL,
      NODE_ENV: process.env.NODE_ENV ?? "development",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  server.stdout.pipe(logStream);
  server.stderr.pipe(logStream);

  for (let i = 0; i < 60; i += 1) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`API exited before becoming ready. See ${logPath}`);
    }

    try {
      const res = await fetch(`${BASE_URL}/health`);
      if (res.ok) return;
    } catch {
      // keep waiting
    }
    await delay(1000);
  }

  throw new Error(`API did not become ready in time. See ${logPath}`);
}

async function stopServer() {
  if (!server) return;
  if (server.exitCode === null && server.signalCode === null) {
    server.kill("SIGTERM");
    for (let i = 0; i < 20; i += 1) {
      if (server.exitCode !== null || server.signalCode !== null) break;
      await delay(250);
    }
    if (server.exitCode === null && server.signalCode === null) {
      server.kill("SIGKILL");
    }
  }
}

async function request(method, route, { body, token, headers = {} } = {}) {
  const response = await fetch(`${BASE_URL}${route}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }

  return { status: response.status, json, text, headers: response.headers };
}

function expectStatus(result, expected, label) {
  assert.equal(
    result.status,
    expected,
    `${label} expected HTTP ${expected}, got ${result.status}: ${result.text}`,
  );
}

function expectJson(result, label) {
  assert.notEqual(result.json, null, `${label} expected JSON body`);
  return result.json;
}

async function main() {
  await seedDb();
  await startServer();

  logStep("HEALTH + REQUEST ID");
  const health = await request("GET", "/health", {
    headers: { "X-Request-ID": "smoke-test-request" },
  });
  expectStatus(health, 200, "health");
  assert.equal(expectJson(health, "health").status, "ok");
  assert.equal(health.headers.get("x-request-id"), "smoke-test-request");

  logStep("LOGIN");
  const login = await request("POST", "/auth/login", {
    body: { email: VALID_EMAIL, password: VALID_PASSWORD },
  });
  expectStatus(login, 201, "login");
  const loginJson = expectJson(login, "login");
  assert.equal(typeof loginJson.accessToken, "string");
  assert.equal(loginJson.expiresIn, 3600);
  const token = loginJson.accessToken;

  logStep("SEED MENU VIA API");
  const category = await request("POST", "/menu/categories", {
    token,
    body: { name: "Burgers", displayOrder: 1, isActive: true },
  });
  expectStatus(category, 201, "create category");
  const categoryJson = expectJson(category, "category");

  const toppingsGroup = await request("POST", "/menu/modifier-groups", {
    token,
    body: { name: "Toppings", required: true, minSelections: 1, maxSelections: 2, displayOrder: 1 },
  });
  expectStatus(toppingsGroup, 201, "create toppings group");
  const toppingsGroupJson = expectJson(toppingsGroup, "toppings group");

  const drinksGroup = await request("POST", "/menu/modifier-groups", {
    token,
    body: { name: "Drinks", required: false, minSelections: 0, maxSelections: 1, displayOrder: 2 },
  });
  expectStatus(drinksGroup, 201, "create drinks group");
  const drinksGroupJson = expectJson(drinksGroup, "drinks group");

  const extraCheese = await request("POST", "/menu/modifiers", {
    token,
    body: {
      modifierGroupId: toppingsGroupJson.id,
      name: "Extra Cheese",
      priceAdjustment: 1.5,
      displayOrder: 1,
    },
  });
  expectStatus(extraCheese, 201, "create extra cheese");
  const extraCheeseJson = expectJson(extraCheese, "extra cheese");

  const bacon = await request("POST", "/menu/modifiers", {
    token,
    body: {
      modifierGroupId: toppingsGroupJson.id,
      name: "Bacon",
      priceAdjustment: 2,
      displayOrder: 2,
    },
  });
  expectStatus(bacon, 201, "create bacon");
  const baconJson = expectJson(bacon, "bacon");

  const coke = await request("POST", "/menu/modifiers", {
    token,
    body: {
      modifierGroupId: drinksGroupJson.id,
      name: "Coke",
      priceAdjustment: 3,
      displayOrder: 1,
    },
  });
  expectStatus(coke, 201, "create coke");
  const cokeJson = expectJson(coke, "coke");

  const burger = await request("POST", "/menu/items", {
    token,
    body: {
      categoryId: categoryJson.id,
      name: "Classic Burger",
      price: 10.5,
      isAvailable: true,
      displayOrder: 1,
      modifierGroupIds: [toppingsGroupJson.id],
    },
  });
  expectStatus(burger, 201, "create burger");
  const burgerJson = expectJson(burger, "burger");

  const combo = await request("POST", "/menu/items", {
    token,
    body: {
      categoryId: categoryJson.id,
      name: "Combo Meal",
      price: 15,
      isAvailable: true,
      displayOrder: 2,
      modifierGroupIds: [drinksGroupJson.id],
    },
  });
  expectStatus(combo, 201, "create combo");
  const comboJson = expectJson(combo, "combo");

  logStep("PUBLIC MENU");
  const menu = await request("GET", "/menu");
  expectStatus(menu, 200, "menu");
  const menuJson = expectJson(menu, "menu");
  assert.ok(Array.isArray(menuJson));
  assert.equal(menuJson[0].name, "Burgers");

  logStep("HAPPY PATH ORDER");
  const order = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Alice",
      customerPhone: "5551234567",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 2,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(order, 201, "create order");
  const orderJson = expectJson(order, "order");
  assert.equal(orderJson.version, 0);
  assert.equal(orderJson.orderNumber.startsWith("ORD-"), true);
  assert.equal(Number(orderJson.subtotal), 24);
  assert.equal(Number(orderJson.tax), 1.92);
  assert.equal(Number(orderJson.total), 25.92);

  const orderDetail = await request("GET", `/orders/${orderJson.id}`, { token });
  expectStatus(orderDetail, 200, "order detail");
  const orderDetailJson = expectJson(orderDetail, "order detail");
  assert.equal(orderDetailJson.items[0].menuItemName, "Classic Burger");
  assert.equal(Number(orderDetailJson.items[0].unitPrice), 12);
  assert.equal(orderDetailJson.items[0].modifiers[0].modifierName, "Extra Cheese");
  assert.equal(Number(orderDetailJson.items[0].modifiers[0].priceAdjustment), 1.5);

  logStep("PAGINATION");
  const ordersPage = await request("GET", "/orders?page=1&limit=2", { token });
  expectStatus(ordersPage, 200, "orders page");
  const ordersPageJson = expectJson(ordersPage, "orders page");
  assert.equal(Array.isArray(ordersPageJson.data), true);
  assert.equal(typeof ordersPageJson.meta.total, "number");

  const customersPage = await request("GET", "/customers?page=1&limit=2", { token });
  expectStatus(customersPage, 200, "customers page");
  const customersPageJson = expectJson(customersPage, "customers page");
  assert.equal(Array.isArray(customersPageJson.data), true);
  assert.equal(typeof customersPageJson.meta.total, "number");

  logStep("CUSTOMER API");
  const customer = await request("GET", `/customers/${orderJson.customerId}`, { token });
  expectStatus(customer, 200, "customer by id");
  const customerJson = expectJson(customer, "customer");
  assert.equal(customerJson.phone, "5551234567");

  const duplicate = await request("POST", "/customers", {
    body: { name: "Bob", phone: "5551234567" },
  });
  expectStatus(duplicate, 409, "duplicate customer");

  logStep("CHEAT TESTS");
  const injectedPrice = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cheat1",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
          unitPrice: 0.01,
        },
      ],
    },
  });
  expectStatus(injectedPrice, 201, "price injection");
  assert.equal(Number(expectJson(injectedPrice, "price injection").items[0].unitPrice), 12);

  const fakeModifier = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cheat2",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: "fake-modifier-id", quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(fakeModifier, 400, "fake modifier");

  const wrongModifier = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cheat3",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: cokeJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(wrongModifier, 400, "wrong modifier");

  const requiredMissing = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cheat4",
      type: "DINE_IN",
      items: [
        { menuItemId: burgerJson.id, quantity: 1, modifierSelections: [] },
      ],
    },
  });
  expectStatus(requiredMissing, 400, "missing required modifier");

  const tooMany = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cheat5",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [
            { modifierId: extraCheeseJson.id, quantity: 2 },
            { modifierId: baconJson.id, quantity: 1 },
          ],
        },
      ],
    },
  });
  expectStatus(tooMany, 400, "too many modifiers");

  const unavailableUpdate = await request("PATCH", `/menu/items/${burgerJson.id}`, {
    token,
    body: { isAvailable: false },
  });
  expectStatus(unavailableUpdate, 200, "make burger unavailable");

  const unavailableItem = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cheat6",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(unavailableItem, 400, "unavailable item");

  const burgerRestore = await request("PATCH", `/menu/items/${burgerJson.id}`, {
    token,
    body: { name: "Classic Burger", price: 10.5, isAvailable: true },
  });
  expectStatus(burgerRestore, 200, "restore burger");

  logStep("SNAPSHOT VERIFICATION");
  const burgerMenuUpdate = await request("PATCH", `/menu/items/${burgerJson.id}`, {
    token,
    body: { name: "Smash Burger Deluxe", price: 12, isAvailable: true },
  });
  expectStatus(burgerMenuUpdate, 200, "burger price update");

  const modifierUpdate = await request("PATCH", `/menu/modifiers/${extraCheeseJson.id}`, {
    token,
    body: { priceAdjustment: 2.5 },
  });
  expectStatus(modifierUpdate, 200, "modifier price update");

  const snapshotOrder = await request("GET", `/orders/${orderJson.id}`, { token });
  expectStatus(snapshotOrder, 200, "snapshot order");
  const snapshotOrderJson = expectJson(snapshotOrder, "snapshot order");
  assert.equal(snapshotOrderJson.items[0].menuItemName, "Classic Burger");
  assert.equal(Number(snapshotOrderJson.items[0].unitPrice), 12);
  assert.equal(snapshotOrderJson.items[0].modifiers[0].modifierName, "Extra Cheese");
  assert.equal(Number(snapshotOrderJson.items[0].modifiers[0].priceAdjustment), 1.5);

  logStep("ORDER LIFECYCLE + LOYALTY");
  let version = orderJson.version;

  const paid = await request("PATCH", `/orders/${orderJson.id}/payment-status`, {
    token,
    body: { status: "PAID", expectedVersion: version },
  });
  expectStatus(paid, 200, "payment update");
  const paidJson = expectJson(paid, "payment update");
  version = paidJson.version;

  const staleConflict = await request("PATCH", `/orders/${orderJson.id}/status`, {
    token,
    body: { status: "CONFIRMED", expectedVersion: 0 },
  });
  expectStatus(staleConflict, 409, "stale version conflict");

  const confirmed = await request("PATCH", `/orders/${orderJson.id}/status`, {
    token,
    body: { status: "CONFIRMED", expectedVersion: version },
  });
  expectStatus(confirmed, 200, "confirm order");
  const confirmedJson = expectJson(confirmed, "confirmed order");
  version = confirmedJson.version;

  const preparing = await request("PATCH", `/orders/${orderJson.id}/status`, {
    token,
    body: { status: "PREPARING", expectedVersion: version },
  });
  expectStatus(preparing, 200, "prepare order");
  version = expectJson(preparing, "preparing order").version;

  const ready = await request("PATCH", `/orders/${orderJson.id}/status`, {
    token,
    body: { status: "READY", expectedVersion: version },
  });
  expectStatus(ready, 200, "ready order");
  version = expectJson(ready, "ready order").version;

  const completed = await request("PATCH", `/orders/${orderJson.id}/status`, {
    token,
    body: { status: "COMPLETED", expectedVersion: version },
  });
  expectStatus(completed, 200, "complete order");
  const completedJson = expectJson(completed, "completed order");
  assert.equal(completedJson.status, "COMPLETED");
  assert.equal(completedJson.version, version + 1);

  const invalidTransition = await request("PATCH", `/orders/${orderJson.id}/status`, {
    token,
    body: { status: "READY", expectedVersion: completedJson.version },
  });
  expectStatus(invalidTransition, 409, "invalid transition after completion");

  const events = await request("GET", `/orders/${orderJson.id}/events`, { token });
  expectStatus(events, 200, "order events");
  const eventsJson = expectJson(events, "events");
  assert.equal(eventsJson.length, 6);
  assert.deepEqual(eventsJson.map((event) => event.type), [
    "ORDER_CREATED",
    "PAYMENT_STATUS_CHANGED",
    "STATUS_CHANGED",
    "STATUS_CHANGED",
    "STATUS_CHANGED",
    "STATUS_CHANGED",
  ]);

  const loyaltyAccount = await request("GET", `/loyalty/${orderJson.customerId}`, { token });
  expectStatus(loyaltyAccount, 200, "loyalty account");
  const loyaltyAccountJson = expectJson(loyaltyAccount, "loyalty account");
  assert.equal(Number(loyaltyAccountJson.currentBalance), 25);

  const loyaltyTransactions = await request("GET", `/loyalty/${orderJson.customerId}/transactions?page=1&limit=5`, { token });
  expectStatus(loyaltyTransactions, 200, "loyalty transactions");
  const loyaltyTransactionsJson = expectJson(loyaltyTransactions, "loyalty transactions");
  assert.equal(Array.isArray(loyaltyTransactionsJson.data), true);
  assert.equal(loyaltyTransactionsJson.meta.total >= 1, true);

  const redeem = await request("POST", "/loyalty/redeem", {
    token,
    body: { customerId: orderJson.customerId, points: 1 },
  });
  expectStatus(redeem, 201, "redeem");

  const loyaltyAfterRedeem = await request("GET", `/loyalty/${orderJson.customerId}`, { token });
  expectStatus(loyaltyAfterRedeem, 200, "loyalty after redeem");
  assert.equal(Number(expectJson(loyaltyAfterRedeem, "loyalty after redeem").currentBalance), 24);

  logStep("CANCEL + KITCHEN");
  const cancelMe = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Cancel Me",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(cancelMe, 201, "create cancel order");
  const cancelMeJson = expectJson(cancelMe, "cancel order");
  const canceled = await request("PATCH", `/orders/${cancelMeJson.id}/cancel`, { token });
  expectStatus(canceled, 200, "cancel order");
  assert.equal(expectJson(canceled, "cancel order").status, "CANCELLED");

  const vipQueueOrder = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Kitchen VIP",
      type: "DINE_IN",
      priority: "VIP",
      estimatedPrepMinutes: 10,
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(vipQueueOrder, 201, "create vip order");
  const vipQueueOrderJson = expectJson(vipQueueOrder, "vip queue order");

  const normalQueueOrder = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Kitchen Normal",
      type: "DINE_IN",
      priority: "NORMAL",
      estimatedPrepMinutes: 15,
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(normalQueueOrder, 201, "create normal queue order");
  const normalQueueOrderJson = expectJson(normalQueueOrder, "normal queue order");

  const vipVersion = vipQueueOrderJson.version;
  const vipConfirmed = await request("PATCH", `/orders/${vipQueueOrderJson.id}/status`, {
    token,
    body: { status: "CONFIRMED", expectedVersion: vipVersion },
  });
  expectStatus(vipConfirmed, 200, "confirm vip");

  const normalConfirmed = await request("PATCH", `/orders/${normalQueueOrderJson.id}/status`, {
    token,
    body: { status: "CONFIRMED", expectedVersion: normalQueueOrderJson.version },
  });
  expectStatus(normalConfirmed, 200, "confirm normal");

  const queue = await request("GET", "/kitchen/orders", { token });
  expectStatus(queue, 200, "kitchen queue");
  const queueJson = expectJson(queue, "kitchen queue");
  assert.equal(queueJson[0].priority, "VIP");

  const invalidStart = await request("POST", `/kitchen/orders/${cancelMeJson.id}/start`, { token });
  expectStatus(invalidStart, 409, "invalid kitchen start");

  const vipStart = await request("POST", `/kitchen/orders/${vipQueueOrderJson.id}/start`, { token });
  expectStatus(vipStart, 200, "vip start");
  const vipStartedJson = expectJson(vipStart, "vip start");
  assert.equal(vipStartedJson.status, "PREPARING");
  assert.equal(vipStartedJson.remainingPrepMinutes, 10);

  const vipReady = await request("POST", `/kitchen/orders/${vipQueueOrderJson.id}/ready`, { token });
  expectStatus(vipReady, 200, "vip ready");
  const vipReadyJson = expectJson(vipReady, "vip ready");
  assert.equal(vipReadyJson.status, "READY");

  const vipComplete = await request("POST", `/kitchen/orders/${vipQueueOrderJson.id}/complete`, { token });
  expectStatus(vipComplete, 200, "vip complete");
  const vipCompleteJson = expectJson(vipComplete, "vip complete");
  assert.equal(vipCompleteJson.status, "COMPLETED");

  const vipCompleteAgain = await request("POST", `/kitchen/orders/${vipQueueOrderJson.id}/complete`, { token });
  expectStatus(vipCompleteAgain, 200, "vip complete idempotent");
  assert.equal(expectJson(vipCompleteAgain, "vip complete idempotent").status, "COMPLETED");

  const queueAfter = await request("GET", "/kitchen/orders", { token });
  expectStatus(queueAfter, 200, "kitchen queue after completion");
  const queueAfterJson = expectJson(queueAfter, "kitchen queue after completion");
  assert.equal(queueAfterJson.some((item) => item.orderNumber === vipQueueOrderJson.orderNumber), false);

  logStep("KITCHEN LOYALTY INTEGRATION");
  const kitchenLoyalty = await request("POST", "/orders", {
    token,
    body: {
      customerName: "Kitchen Loyalty",
      customerPhone: "5559998888",
      type: "DINE_IN",
      items: [
        {
          menuItemId: burgerJson.id,
          quantity: 1,
          modifierSelections: [{ modifierId: extraCheeseJson.id, quantity: 1 }],
        },
      ],
    },
  });
  expectStatus(kitchenLoyalty, 201, "create kitchen loyalty order");
  const kitchenLoyaltyJson = expectJson(kitchenLoyalty, "kitchen loyalty order");

  let kVersion = kitchenLoyaltyJson.version;
  const kPaid = await request("PATCH", `/orders/${kitchenLoyaltyJson.id}/payment-status`, {
    token,
    body: { status: "PAID", expectedVersion: kVersion },
  });
  expectStatus(kPaid, 200, "kitchen loyalty paid");
  kVersion = expectJson(kPaid, "kitchen loyalty paid").version;

  const kConfirmed = await request("PATCH", `/orders/${kitchenLoyaltyJson.id}/status`, {
    token,
    body: { status: "CONFIRMED", expectedVersion: kVersion },
  });
  expectStatus(kConfirmed, 200, "kitchen loyalty confirmed");
  kVersion = expectJson(kConfirmed, "kitchen loyalty confirmed").version;

  const kPreparing = await request("PATCH", `/orders/${kitchenLoyaltyJson.id}/status`, {
    token,
    body: { status: "PREPARING", expectedVersion: kVersion },
  });
  expectStatus(kPreparing, 200, "kitchen loyalty preparing");
  kVersion = expectJson(kPreparing, "kitchen loyalty preparing").version;

  await request("POST", `/kitchen/orders/${kitchenLoyaltyJson.id}/ready`, { token });
  const kComplete = await request("POST", `/kitchen/orders/${kitchenLoyaltyJson.id}/complete`, { token });
  expectStatus(kComplete, 200, "kitchen loyalty complete");
  assert.equal(expectJson(kComplete, "kitchen loyalty complete").status, "COMPLETED");

  const kitchenLoyaltyBalance = await request("GET", "/loyalty/" + kitchenLoyaltyJson.customerId, { token });
  expectStatus(kitchenLoyaltyBalance, 200, "kitchen loyalty balance");
  assert.equal(Number(expectJson(kitchenLoyaltyBalance, "kitchen loyalty balance").currentBalance), 15);

  logStep("RATE LIMIT");
  for (let i = 1; i <= 4; i += 1) {
    const attempt = await request("POST", "/auth/login", {
      body: { email: "bad@test.com", password: "wrong" },
    });
    expectStatus(attempt, 401, `login attempt ${i}`);
  }
  const rateLimited = await request("POST", "/auth/login", {
    body: { email: "bad@test.com", password: "wrong" },
  });
  expectStatus(rateLimited, 429, "rate limited login");

  if (prisma) {
    await prisma.$disconnect();
  }
  await stopServer();
  await new Promise((resolve) => logStream.end(resolve));
  await rm(tempDir, { recursive: true, force: true });
  console.log("E2E suite passed");
}

try {
  await main();
} catch (error) {
  await stopServer();
  await new Promise((resolve) => logStream.end(resolve));
  if (prisma) {
    await prisma.$disconnect().catch(() => {});
  }
  console.error(error);
  console.error(`Server log: ${logPath}`);
  process.exitCode = 1;
}
