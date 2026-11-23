import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { BrandingService } from "./branding.service";
import { DEFAULT_BRANDING, validateAssetUrl } from "./branding.types";

function makeHarness(seedRestaurants: Array<{ id: string; name: string; slug: string; branding?: any }> = []) {
  const restaurants = new Map<string, any>();
  const brandings = new Map<string, any>();
  const cache = new Map<string, any>();
  const emitted: Array<{ event: string; payload: any }> = [];

  for (const r of seedRestaurants) {
    restaurants.set(r.id, { id: r.id, name: r.name, slug: r.slug, timezone: "Australia/Adelaide", createdAt: new Date() });
    if (r.branding) {
      brandings.set(r.id, { restaurantId: r.id, ...r.branding });
    }
  }

  const prisma: any = {
    restaurant: {
      findFirst: async ({ where }: any = {}) => {
        const list = [...restaurants.values()];
        const match = where?.slug
          ? list.find((r) => r.slug === where.slug && (!where.id?.not || r.id !== where.id.not))
          : list[0];
        if (!match) return null;
        return { ...match, branding: brandings.get(match.id) ?? null };
      },
      findUnique: async ({ where }: any) => {
        const match = restaurants.get(where.id);
        if (!match) return null;
        return { ...match, branding: brandings.get(match.id) ?? null };
      },
      create: async ({ data }: any) => {
        const created = { id: `rest-${restaurants.size + 1}`, timezone: "Australia/Adelaide", createdAt: new Date(), ...data };
        restaurants.set(created.id, created);
        return { ...created, branding: null };
      },
      update: async ({ where, data }: any) => {
        const row = restaurants.get(where.id);
        Object.assign(row, data);
        return row;
      },
    },
    restaurantBranding: {
      findUnique: async ({ where }: any) => {
        if (where.customDomain) {
          const b = [...brandings.values()].find((item) => item.customDomain === where.customDomain);
          if (!b) return null;
          return { ...b, restaurant: restaurants.get(b.restaurantId) };
        }
        return brandings.get(where.restaurantId) ?? null;
      },
      findFirst: async ({ where }: any) => {
        return (
          [...brandings.values()].find(
            (item) =>
              item.customDomain === where.customDomain &&
              (!where.restaurantId?.not || item.restaurantId !== where.restaurantId.not),
          ) ?? null
        );
      },
      findMany: async () => [...brandings.values()].filter((b) => Boolean(b.customDomain)),
      upsert: async ({ where, update, create }: any) => {
        const existing = brandings.get(where.restaurantId);
        const saved = existing ? { ...existing, ...update } : { id: `br-${brandings.size + 1}`, ...create };
        brandings.set(where.restaurantId, saved);
        return saved;
      },
    },
  };

  const redis: any = {
    get: async (k: string) => cache.get(k) ?? null,
    set: async (k: string, v: any) => {
      cache.set(k, v);
    },
    del: async (k: string) => {
      cache.delete(k);
    },
  };

  const eventsGateway: any = {
    emitBrandingChanged: (payload: any) => emitted.push({ event: "branding.changed", payload }),
  };

  return { service: new BrandingService(prisma, redis, eventsGateway), cache, emitted, brandings };
}

describe("BrandingService", () => {
  it("returns the Burgundy & Champagne palette by default when no restaurant exists", async () => {
    const { service } = makeHarness();
    const res = await service.getPublicBranding();

    assert.equal(res.primaryColor, "#914F59");
    assert.equal(res.primaryDarkColor, "#542B35");
    assert.equal(res.secondaryColor, "#D6BDA5");
    assert.equal(res.backgroundColor, "#F5F0E9");
    assert.equal(res.surfaceColor, "#FFFFFF");
    assert.equal(res.textPrimaryColor, "#292725");
    assert.equal(res.textSecondaryColor, "#827A74");
    assert.equal(res.borderColor, "#E5DCD2");
    assert.equal(res.accentColor, "#B87950");
    assert.equal(res.businessName, DEFAULT_BRANDING.businessName);
  });

  it("isolates tenant branding by restaurantId and customDomain", async () => {
    const { service } = makeHarness([
      {
        id: "r1",
        name: "Bistro One",
        slug: "bistro-one",
        branding: { businessName: "Bistro One", primaryColor: "#542B35", customDomain: "one.example.com" },
      },
      {
        id: "r2",
        name: "Bistro Two",
        slug: "bistro-two",
        branding: { businessName: "Bistro Two", primaryColor: "#7A3B2E", customDomain: "two.example.com" },
      },
    ]);

    const b1 = await service.getTenantBranding("r1");
    const b2 = await service.getTenantBranding("r2");
    assert.equal(b1.businessName, "Bistro One");
    assert.equal(b2.businessName, "Bistro Two");
    assert.notEqual(b1.primaryColor, b2.primaryColor);

    const byDomain = await service.getPublicBranding({ domain: "https://two.example.com:443/login" });
    assert.equal(byDomain.restaurantId, "r2");
    assert.equal(byDomain.businessName, "Bistro Two");

    const bySlug = await service.getPublicBranding({ tenantSlug: "bistro-one" });
    assert.equal(bySlug.restaurantId, "r1");
  });

  it("enforces admin role authorization on branding updates and reset", async () => {
    const { service } = makeHarness([{ id: "r1", name: "Bistro One", slug: "bistro-one" }]);

    await assert.rejects(
      () => service.updateBranding({ userId: "u-staff", role: "staff", restaurantId: "r1" }, { businessName: "Hacked" }),
      (err: any) => err instanceof ForbiddenException,
    );

    await assert.rejects(
      () => service.resetBranding({ userId: "u-staff", role: "staff", restaurantId: "r1" }),
      (err: any) => err instanceof ForbiddenException,
    );

    const updated = await service.updateBranding(
      { userId: "u-admin", role: "admin", restaurantId: "r1" },
      { businessName: "Atelier Rouge", primaryColor: "#7E3544" },
    );
    assert.equal(updated.businessName, "Atelier Rouge");
    assert.equal(updated.primaryColor, "#7E3544");
  });

  it("rejects duplicate custom domains across tenants", async () => {
    const { service } = makeHarness([
      {
        id: "r1",
        name: "Bistro One",
        slug: "bistro-one",
        branding: { businessName: "Bistro One", customDomain: "shared.example.com" },
      },
      { id: "r2", name: "Bistro Two", slug: "bistro-two" },
    ]);

    await assert.rejects(
      () =>
        service.updateBranding(
          { userId: "u-admin", role: "admin", restaurantId: "r2" },
          { customDomain: "shared.example.com" },
        ),
      (err: any) => err instanceof ConflictException,
    );
  });

  it("validates asset URLs and rejects unsafe javascript/script SVG payloads", () => {
    assert.equal(validateAssetUrl("https://cdn.example.com/logo.png", "logoUrl"), "https://cdn.example.com/logo.png");
    assert.equal(validateAssetUrl("/favicon.svg", "faviconUrl"), "/favicon.svg");

    const validPng = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    assert.equal(validateAssetUrl(validPng, "logoUrl"), validPng);

    assert.throws(
      () => validateAssetUrl("javascript:alert(1)", "logoUrl"),
      (err: any) => err instanceof BadRequestException,
    );

    const badSvg = `data:image/svg+xml;base64,${Buffer.from("<svg><script>alert(1)</script></svg>").toString("base64")}`;
    assert.throws(
      () => validateAssetUrl(badSvg, "logoUrl"),
      (err: any) => err instanceof BadRequestException,
    );
  });
});
