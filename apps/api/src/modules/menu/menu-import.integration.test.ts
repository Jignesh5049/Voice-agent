import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { MenuService } from "./menu.service";

/**
 * Integration tests for the CSV import WRITE path.
 *
 * The parser and planner are covered by csv-import.test.ts. What was untested
 * is the orchestration in between: that categories are created before the items
 * that reference them, that create/update are called with the right arguments,
 * that one failing row does not abandon the rest, and that a dry run writes
 * nothing at all.
 *
 * Driven through a fake repository rather than a real database. That is
 * deliberate: every risk in this code path is about WHICH calls are made with
 * WHAT arguments, which a fake records exactly, and it runs without
 * infrastructure. Prisma's own SQL is not what is in doubt here.
 */

const HEADER = "category,name,price,description,available,imageUrl";

interface Call {
  method: string;
  args: any[];
}

function makeService(opts: {
  menu?: any[];
  failOnItemName?: string;
} = {}) {
  const calls: Call[] = [];
  let categorySeq = 0;
  const menu = opts.menu ?? [];

  const repository: any = {
    getPublicMenu: async () => menu,
    createCategory: async (data: any) => {
      calls.push({ method: "createCategory", args: [data] });
      return { id: `cat-new-${++categorySeq}`, ...data };
    },
    createMenuItem: async (data: any) => {
      calls.push({ method: "createMenuItem", args: [data] });
      if (opts.failOnItemName && data.name === opts.failOnItemName) {
        throw new Error("database says no");
      }
      return { id: "item-new", ...data };
    },
    updateMenuItem: async (id: string, data: any) => {
      calls.push({ method: "updateMenuItem", args: [id, data] });
      if (opts.failOnItemName && data.name === opts.failOnItemName) {
        throw new Error("database says no");
      }
      return { id, ...data };
    },
  };

  const redis: any = {
    get: async () => null,
    set: async () => undefined,
    del: async (key: string) => {
      calls.push({ method: "redis.del", args: [key] });
    },
  };

  const eventsGateway: any = {
    emitMenuChanged: (reason: string) => {
      calls.push({ method: "emitMenuChanged", args: [reason] });
    },
  };

  return { service: new MenuService(repository, redis, eventsGateway), calls };
}

const existingMenu = [
  {
    id: "cat-burgers",
    name: "Burgers",
    items: [
      {
        id: "item-veg",
        name: "Veg Burger",
        price: 10,
        description: "Salad and sauce",
        isAvailable: true,
        imageUrl: null,
      },
    ],
  },
];

describe("importMenuCsv — dry run", () => {
  it("writes absolutely nothing", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    const plan = await service.importMenuCsv(
      [HEADER, "Sides,Chips,5.00", "Burgers,Veg Burger,12.50"].join("\n"),
      { dryRun: true },
    );

    assert.equal(plan.applied, false);
    assert.equal(plan.summary.create, 1);
    assert.equal(plan.summary.update, 1);

    // The whole point of a dry run. Not "no items written" — NOTHING written,
    // including categories and the cache.
    const writes = calls.filter((c) => c.method !== "getPublicMenu");
    assert.deepEqual(writes, [], `dry run performed writes: ${JSON.stringify(writes)}`);
  });

  it("is the default when the caller says nothing", async () => {
    const { service, calls } = makeService({ menu: existingMenu });
    const plan = await service.importMenuCsv(`${HEADER}\nSides,Chips,5.00`);
    assert.equal(plan.applied, false);
    assert.equal(calls.length, 0);
  });
});

describe("importMenuCsv — apply", () => {
  it("creates a missing category BEFORE the item that references it", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(`${HEADER}\nSides,Chips,5.00`, { dryRun: false });

    const catIdx = calls.findIndex((c) => c.method === "createCategory");
    const itemIdx = calls.findIndex((c) => c.method === "createMenuItem");
    assert.ok(catIdx !== -1, "category was not created");
    assert.ok(itemIdx !== -1, "item was not created");
    assert.ok(catIdx < itemIdx, "category must be created before the item referencing it");

    // And the item must point at the category that was just made.
    assert.equal(calls[itemIdx].args[0].categoryId, "cat-new-1");
  });

  it("creates a shared new category only once for several rows", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(
      [HEADER, "Sides,Chips,5.00", "Sides,Gravy,2.00"].join("\n"),
      { dryRun: false },
    );

    assert.equal(calls.filter((c) => c.method === "createCategory").length, 1);
    const items = calls.filter((c) => c.method === "createMenuItem");
    assert.equal(items.length, 2);
    assert.equal(items[0].args[0].categoryId, items[1].args[0].categoryId);
  });

  it("reuses an existing category rather than duplicating it", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(`${HEADER}\nBurgers,Cheese Burger,11.00`, { dryRun: false });

    assert.equal(calls.filter((c) => c.method === "createCategory").length, 0);
    const created = calls.find((c) => c.method === "createMenuItem");
    assert.equal(created!.args[0].categoryId, "cat-burgers");
  });

  it("passes the parsed values through to createMenuItem", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(
      `${HEADER}\nSides,Chips,5.50,Hot chips,false,https://x/c.png`,
      { dryRun: false },
    );

    const data = calls.find((c) => c.method === "createMenuItem")!.args[0];
    assert.equal(data.name, "Chips");
    assert.equal(data.price, 5.5);
    assert.equal(data.description, "Hot chips");
    assert.equal(data.isAvailable, false);
    assert.equal(data.imageUrl, "https://x/c.png");
    // The CSV has no modifier column; an imported item has none.
    assert.deepEqual(data.modifierGroupIds, []);
  });

  it("updates an existing item by id, not by creating a second one", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(`${HEADER}\nBurgers,Veg Burger,12.50`, { dryRun: false });

    assert.equal(calls.filter((c) => c.method === "createMenuItem").length, 0);
    const update = calls.find((c) => c.method === "updateMenuItem")!;
    assert.equal(update.args[0], "item-veg");
    assert.equal(update.args[1].price, 12.5);
  });

  it("does not clear a description the file did not carry", async () => {
    // A three-column file means "not specified", not "wipe what the menu
    // editor has". Sending description: undefined would blank it.
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(`category,name,price\nBurgers,Veg Burger,12.50`, {
      dryRun: false,
    });

    const update = calls.find((c) => c.method === "updateMenuItem")!;
    assert.ok(
      !("description" in update.args[1]),
      `description must be absent, got ${JSON.stringify(update.args[1])}`,
    );
  });

  it("does not write at all for an unchanged row", async () => {
    // Idempotency at the write layer: re-importing the same file must not churn
    // the database or bump updatedAt on every item.
    const { service, calls } = makeService({ menu: existingMenu });

    const plan = await service.importMenuCsv(
      `${HEADER}\nBurgers,Veg Burger,10.00,Salad and sauce,true`,
      { dryRun: false },
    );

    assert.equal(plan.summary.unchanged, 1);
    assert.equal(calls.filter((c) => c.method === "updateMenuItem").length, 0);
    assert.equal(calls.filter((c) => c.method === "createMenuItem").length, 0);
  });

  it("keeps going after a row fails, and reports which one", async () => {
    // One bad row must not abandon the other forty, and the failure must be
    // surfaced rather than swallowed.
    const { service, calls } = makeService({ menu: existingMenu, failOnItemName: "Gravy" });

    const plan = await service.importMenuCsv(
      [HEADER, "Sides,Chips,5.00", "Sides,Gravy,2.00", "Sides,Salad,4.00"].join("\n"),
      { dryRun: false },
    );

    assert.equal(calls.filter((c) => c.method === "createMenuItem").length, 3, "all rows attempted");
    assert.equal(plan.errors.length, 1);
    assert.equal(plan.errors[0].line, 3, "must name the failing line");
    assert.match(plan.errors[0].message, /database says no/);
    assert.equal(plan.summary.failed, 1);
  });

  it("invalidates the menu cache and notifies the MCP after writing", async () => {
    // Without this the voice agent keeps serving the old menu from its own
    // cache until the TTL expires.
    const { service, calls } = makeService({ menu: existingMenu });

    await service.importMenuCsv(`${HEADER}\nSides,Chips,5.00`, { dryRun: false });

    assert.ok(calls.some((c) => c.method === "redis.del"), "menu cache not invalidated");
    assert.ok(calls.some((c) => c.method === "emitMenuChanged"), "menu.changed not emitted");
  });

  it("still reports parse errors alongside a successful apply", async () => {
    const { service, calls } = makeService({ menu: existingMenu });

    const plan = await service.importMenuCsv(
      [HEADER, "Sides,Chips,5.00", "Sides,Broken,ten"].join("\n"),
      { dryRun: false },
    );

    assert.equal(plan.applied, true);
    assert.equal(calls.filter((c) => c.method === "createMenuItem").length, 1);
    assert.equal(plan.errors.length, 1);
    assert.equal(plan.errors[0].line, 3);
  });
});

describe("importMenuCsv — idempotency", () => {
  it("a second import of the same file changes nothing", async () => {
    const csv = [HEADER, "Sides,Chips,5.00,Hot chips,true"].join("\n");

    // First run against a menu without Chips: one create.
    const first = makeService({ menu: existingMenu });
    const plan1 = await first.service.importMenuCsv(csv, { dryRun: false });
    assert.equal(plan1.summary.create, 1);

    // Second run against a menu that now contains it: nothing to do.
    const afterImport = [
      ...existingMenu,
      {
        id: "cat-sides",
        name: "Sides",
        items: [
          {
            id: "item-chips",
            name: "Chips",
            price: 5,
            description: "Hot chips",
            isAvailable: true,
            imageUrl: null,
          },
        ],
      },
    ];
    const second = makeService({ menu: afterImport });
    const plan2 = await second.service.importMenuCsv(csv, { dryRun: false });

    assert.equal(plan2.summary.create, 0);
    assert.equal(plan2.summary.update, 0);
    assert.equal(plan2.summary.unchanged, 1);
    assert.equal(
      second.calls.filter((c) => c.method.startsWith("create") || c.method.startsWith("update")).length,
      0,
      "re-import must not write",
    );
  });
});
