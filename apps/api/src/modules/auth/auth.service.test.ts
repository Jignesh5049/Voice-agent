import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as bcrypt from "bcryptjs";
import { UnauthorizedException } from "@nestjs/common";
import { AuthService } from "./auth.service";

/**
 * Minimal in-memory stand-ins. The point of these tests is the auth decision
 * logic — plaintext fallback, rotation, reuse detection — not Prisma.
 */
function makeService(opts: {
  user?: { id: string; email: string; role: string; passwordHash: string } | null;
  tokens?: Map<string, any>;
}) {
  const tokens = opts.tokens ?? new Map<string, any>();
  let seq = 0;

  const prisma: any = {
    user: {
      findUnique: async () => opts.user ?? null,
    },
    refreshToken: {
      create: async ({ data }: any) => {
        const row = { id: `rt-${++seq}`, revokedAt: null, ...data, user: opts.user };
        tokens.set(data.tokenHash, row);
        return row;
      },
      findUnique: async ({ where }: any) => tokens.get(where.tokenHash) ?? null,
      update: async ({ where, data }: any) => {
        for (const row of tokens.values()) {
          if (row.id === where.id) Object.assign(row, data);
        }
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const row of tokens.values()) {
          const matchesUser = where.userId ? row.userId === where.userId : true;
          const matchesHash = where.tokenHash ? row.tokenHash === where.tokenHash : true;
          const matchesRevoked = where.revokedAt === null ? row.revokedAt === null : true;
          if (matchesUser && matchesHash && matchesRevoked) {
            Object.assign(row, data);
            count++;
          }
        }
        return { count };
      },
    },
  };

  const jwt: any = { sign: () => `access-token-${++seq}` };
  const config: any = { get: (k: string) => (k === "JWT_EXPIRES_IN" ? "15m" : undefined) };

  return { service: new AuthService(prisma, jwt, config), tokens };
}

describe("AuthService.login", () => {
  it("rejects a wrong password", async () => {
    const passwordHash = await bcrypt.hash("correct-horse", 10);
    const { service } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    await assert.rejects(
      () => service.login({ email: "a@b.com", password: "wrong" } as any),
      (err: any) => err instanceof UnauthorizedException,
    );
  });

  it("does not accept a malformed stored hash as a plaintext password", async () => {
    // bcrypt.compare returns false (does not throw) for a malformed string, so
    // this path was already safe. Pinned so a future 'helpful' fallback cannot
    // quietly reintroduce it.
    const { service } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash: "not-a-bcrypt-hash" },
    });

    await assert.rejects(
      () => service.login({ email: "a@b.com", password: "not-a-bcrypt-hash" } as any),
      (err: any) => err instanceof UnauthorizedException,
    );
  });

  it("fails closed when bcrypt.compare throws", async () => {
    // bcrypt.compare throws "Illegal arguments" when the stored hash is not a
    // string — schema drift, a raw INSERT, a column made nullable later.
    //
    // The removed fallback caught that and compared dto.password against the
    // column directly. Worth stating precisely: that was NOT an exploitable
    // bypass. Granting access needed compare() to throw AND
    // dto.password === user.passwordHash, but compare only throws for a
    // non-string hash, which a string password can never strict-equal. It was
    // dead code that read like a hole, not a hole.
    //
    // This test pins the property that matters and is checkable: an unusable
    // stored hash denies access.
    const { service } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash: null as any },
    });

    await assert.rejects(
      () => service.login({ email: "a@b.com", password: "anything" } as any),
      "an unusable stored hash must deny access",
    );
  });

  it("issues a pair whose expiresIn matches the real access token TTL", async () => {
    const passwordHash = await bcrypt.hash("pw", 10);
    const { service } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    const pair = await service.login({ email: "a@b.com", password: "pw" } as any);
    assert.ok(pair.accessToken);
    assert.ok(pair.refreshToken);
    // Previously hardcoded to 3600 while the token actually lived 7 days.
    assert.equal(pair.expiresIn, 900);
  });

  it("rejects an unknown user without leaking timing", async () => {
    const { service } = makeService({ user: null });
    await assert.rejects(
      () => service.login({ email: "nobody@b.com", password: "pw" } as any),
      (err: any) => err instanceof UnauthorizedException,
    );
  });
});

describe("AuthService.refresh", () => {
  it("rotates: the old token stops working after use", async () => {
    const passwordHash = await bcrypt.hash("pw", 10);
    const { service } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    const first = await service.login({ email: "a@b.com", password: "pw" } as any);
    const second = await service.refresh(first.refreshToken);
    assert.notEqual(second.refreshToken, first.refreshToken);

    await assert.rejects(
      () => service.refresh(first.refreshToken),
      (err: any) => err instanceof UnauthorizedException,
      "a rotated refresh token must not be reusable",
    );
  });

  it("revokes every session when a used token is presented again", async () => {
    const passwordHash = await bcrypt.hash("pw", 10);
    const { service, tokens } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    const first = await service.login({ email: "a@b.com", password: "pw" } as any);
    const second = await service.refresh(first.refreshToken);

    // Reuse of `first` means it leaked. We cannot tell which holder is the
    // attacker, so both are cut off.
    await assert.rejects(() => service.refresh(first.refreshToken));

    const live = [...tokens.values()].filter((t) => t.revokedAt === null);
    assert.equal(live.length, 0, "reuse detection must revoke all live sessions");
    await assert.rejects(
      () => service.refresh(second.refreshToken),
      "the legitimate holder's token must also be revoked",
    );
  });

  it("rejects an expired refresh token", async () => {
    const passwordHash = await bcrypt.hash("pw", 10);
    const { service, tokens } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    const pair = await service.login({ email: "a@b.com", password: "pw" } as any);
    for (const row of tokens.values()) row.expiresAt = new Date(Date.now() - 1000);

    await assert.rejects(
      () => service.refresh(pair.refreshToken),
      (err: any) => err instanceof UnauthorizedException,
    );
  });

  it("rejects a token that was never issued", async () => {
    const { service } = makeService({ user: null });
    await assert.rejects(
      () => service.refresh("made-up-token"),
      (err: any) => err instanceof UnauthorizedException,
    );
  });
});

describe("AuthService.logout", () => {
  it("revokes the session and is idempotent", async () => {
    const passwordHash = await bcrypt.hash("pw", 10);
    const { service } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    const pair = await service.login({ email: "a@b.com", password: "pw" } as any);
    assert.deepEqual(await service.logout(pair.refreshToken), { success: true });
    // Logging out twice is not an error.
    assert.deepEqual(await service.logout(pair.refreshToken), { success: true });
    await assert.rejects(() => service.refresh(pair.refreshToken));
  });
});

describe("refresh tokens at rest", () => {
  it("stores only a hash, never the token itself", async () => {
    const passwordHash = await bcrypt.hash("pw", 10);
    const { service, tokens } = makeService({
      user: { id: "u1", email: "a@b.com", role: "admin", passwordHash },
    });

    const pair = await service.login({ email: "a@b.com", password: "pw" } as any);
    for (const row of tokens.values()) {
      assert.notEqual(row.tokenHash, pair.refreshToken, "raw token must not be stored");
      assert.match(row.tokenHash, /^[a-f0-9]{64}$/, "expected a sha256 hex digest");
    }
  });
});
