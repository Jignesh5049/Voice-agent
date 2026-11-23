import { it } from "node:test";
import assert from "node:assert/strict";
import { OrdersService } from "./orders.service";
import { OrdersQueryDto } from "./dto/orders-query.dto";
import { storeDayBounds } from "../../common/store-time";

it("resolves Today on the server and preserves status/search/type filters", async () => {
  let captured: unknown;
  const service = Object.assign(Object.create(OrdersService.prototype), {
    repository: { findAll: async (page: number, limit: number, filters: unknown) => {
      captured = { page, limit, filters };
      return { data: [], total: 0 };
    } },
  }) as OrdersService;
  const query = Object.assign(new OrdersQueryDto(), {
    period: "today", page: 2, limit: 18, status: "READY", type: "TAKEAWAY", search: "Sam",
    from: "2020-01-01T00:00:00Z", to: "2030-01-01T00:00:00Z",
  });
  await service.findAll(query);
  const { start, end } = storeDayBounds();
  assert.deepEqual(captured, { page: 2, limit: 18, filters: {
    status: "READY", type: "TAKEAWAY", search: "Sam",
    from: start, to: new Date(end.getTime() - 1),
  } });
});

it("keeps explicit historical/rolling ranges and all-time queries working", async () => {
  let captured: unknown;
  const service = Object.assign(Object.create(OrdersService.prototype), {
    repository: { findAll: async (_page: number, _limit: number, filters: unknown) => {
      captured = filters;
      return { data: [], total: 0 };
    } },
  }) as OrdersService;
  const from = "2026-10-01T12:00:00Z";
  const to = "2026-10-01T18:00:00Z";
  await service.findAll(Object.assign(new OrdersQueryDto(), { from, to }));
  assert.deepEqual(captured, { from: new Date(from), to: new Date(to), search: undefined, status: undefined, type: undefined });
  await service.findAll(new OrdersQueryDto());
  assert.deepEqual(captured, { from: undefined, to: undefined, search: undefined, status: undefined, type: undefined });
});
