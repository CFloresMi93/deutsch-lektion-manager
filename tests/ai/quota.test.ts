// Per-user AI quotas and GET /ai/quota (AC-IA-01 at module level, AC-IA-03)
import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiBrake, aiUsage } from "../../src/db/_index";
import { aiQuota, QuotaExceededError } from "../../src/ai/quota";
import { DAILY_QUOTAS } from "../../src/ai/config";
import { nextQuotaReset, quotaDay } from "../../src/ai/reset-time";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let carla: User;

const at = (iso: string) => {
  clock.now = () => new Date(iso);
};

async function getQuota(user: User) {
  const res = await apiRequest("/ai/quota", { headers: user.headers });
  return { status: res.status, body: (await res.json()) as any };
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  carla = await createUserWithApiKey("Carla");
});

afterEach(() => clock.reset());

describe("Pacific reset time", () => {
  test.each([
    ["2026-12-08T22:33:00Z", "2026-12-08", "2026-12-09T08:00:00.000Z"],
    ["2026-12-09T07:59:59Z", "2026-12-08", "2026-12-09T08:00:00.000Z"],
    ["2026-12-09T08:00:00Z", "2026-12-09", "2026-12-10T08:00:00.000Z"],
    // Summer time (UTC-7) and both DST changes
    ["2026-07-01T06:59:00Z", "2026-06-30", "2026-07-01T07:00:00.000Z"],
    ["2026-03-08T07:30:00Z", "2026-03-07", "2026-03-08T08:00:00.000Z"],
    ["2026-03-08T12:00:00Z", "2026-03-08", "2026-03-09T07:00:00.000Z"],
    ["2026-11-01T12:00:00Z", "2026-11-01", "2026-11-02T08:00:00.000Z"],
  ])("%s is Pacific day %s and resets at %s", (now, day, reset) => {
    expect(quotaDay(new Date(now))).toBe(day);
    expect(nextQuotaReset(new Date(now)).toISOString()).toBe(reset);
  });
});

describe("AC-IA-01: per-user daily quota (module level until POST /ai/chat exists)", () => {
  test("the 101st chat reservation of a user is QUOTA_EXCEEDED; another user still can", async () => {
    at("2026-12-08T20:00:00Z");
    for (let i = 0; i < DAILY_QUOTAS.chat; i++) await aiQuota.reserve(anna.user.id, "chat");

    const error = await aiQuota.reserve(anna.user.id, "chat").catch((e) => e);
    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(error.status).toBe(429);
    expect(error.code).toBe("QUOTA_EXCEEDED");
    expect(error.message).toBe("Daily AI quota exceeded");

    await aiQuota.reserve(bruno.user.id, "chat");
    // Other functions of the same user are counted apart
    await aiQuota.reserve(anna.user.id, "rework");

    const { body } = await getQuota(anna);
    expect(body.data.functions.chat).toEqual({ used: 100, limit: 100 });
  });

  test("a call that never reaches the AI does not run when the quota is exhausted", async () => {
    at("2026-12-08T21:00:00Z");
    let called = false;
    const error = await aiQuota
      .consume(anna.user.id, "chat", async () => {
        called = true;
      })
      .catch((e) => e);
    expect(error).toBeInstanceOf(QuotaExceededError);
    expect(called).toBe(false);
  });

  test("the quota is new after Pacific midnight", async () => {
    at("2026-12-09T08:00:01Z");
    await aiQuota.reserve(anna.user.id, "chat");
    const { body } = await getQuota(anna);
    expect(body.data.functions.chat.used).toBe(1);
  });

  test("concurrent reservations never pass the limit", async () => {
    at("2026-12-08T20:00:00Z");
    const results = await Promise.allSettled(
      Array.from({ length: DAILY_QUOTAS.collections + 5 }, () => aiQuota.reserve(carla.user.id, "collections")),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(DAILY_QUOTAS.collections);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(5);
  });

  test("a failed call gives its unit back to the day it was taken from", async () => {
    at("2026-12-09T07:59:59Z");
    const reservation = await aiQuota.reserve(bruno.user.id, "rework");
    at("2026-12-09T08:00:30Z");
    await aiQuota.release(reservation);
    at("2026-12-09T07:59:59Z");
    expect((await aiQuota.summary(bruno.user.id)).functions.rework.used).toBe(0);

    const error = await aiQuota
      .consume(bruno.user.id, "rework", async () => {
        throw new Error("AI failed");
      })
      .catch((e) => e);
    expect(error.message).toBe("AI failed");
    expect((await aiQuota.summary(bruno.user.id)).functions.rework.used).toBe(0);

    expect(await aiQuota.consume(bruno.user.id, "rework", async () => "ok")).toBe("ok");
    expect((await aiQuota.summary(bruno.user.id)).functions.rework.used).toBe(1);
  });
});

describe("AC-IA-03: GET /ai/quota", () => {
  test("returns the shape of ai-quota.json with real usage and the next Pacific midnight", async () => {
    const fresh = await createUserWithApiKey("Dora");
    at("2026-12-08T23:30:00Z");
    for (let i = 0; i < 3; i++) await aiQuota.reserve(fresh.user.id, "chat");
    await aiQuota.reserve(fresh.user.id, "collections");

    const { status, body } = await getQuota(fresh);
    expect(status).toBe(200);
    expect(body).toEqual({
      message: "Quota",
      data: {
        available: true,
        resetsAt: "2026-12-09T08:00:00.000Z",
        functions: {
          chat: { used: 3, limit: 100 },
          collections: { used: 1, limit: 50 },
          rework: { used: 0, limit: 50 },
        },
      },
    });
  });

  test("summer time: resetsAt is 07:00 UTC", async () => {
    at("2026-07-15T12:00:00Z");
    const { body } = await getQuota(anna);
    expect(body.data.resetsAt).toBe("2026-07-16T07:00:00.000Z");
    expect(body.data.functions.chat.used).toBe(0);
  });

  test("available is false while the stored global brake is ahead", async () => {
    at("2026-12-08T23:30:00Z");
    await db.insert(aiBrake).values({ unavailableUntil: new Date("2026-12-09T08:00:00Z") });
    expect((await getQuota(anna)).body.data.available).toBe(false);

    at("2026-12-09T08:00:00Z");
    expect((await getQuota(anna)).body.data.available).toBe(true);
    await db.delete(aiBrake);
  });

  test("usage is stored per user, Pacific day and function", async () => {
    const rows = await db.select().from(aiUsage);
    expect(rows.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.day))).toBe(true);
  });

  test("without an API key it is 401", async () => {
    const res = await apiRequest("/ai/quota");
    expect(res.status).toBe(401);
  });
});
