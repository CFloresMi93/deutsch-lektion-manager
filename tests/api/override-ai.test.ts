// Corrections with AI: POST /lexemes/:id/override/ai and DELETE with private senses (AC-CORR-04, 05, 06)
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { db } from "../../src/lib/client";
import { clock } from "../../src/lib/clock";
import { aiBrake, aiUsage } from "../../src/db/_index";
import { senses } from "../../src/db/models/senses";
import { userOverrides } from "../../src/db/models/overrides";
import { DAILY_QUOTAS } from "../../src/ai/config";
import { nextQuotaReset, quotaDay } from "../../src/ai/reset-time";
import { aiQuota } from "../../src/ai/quota";
import { apiRequest } from "../support/contract-request";
import { useFreshDatabase } from "../support/pglite-client";
import { createUserWithApiKey } from "../support/auth";
import { createCollection, seedLexemes } from "../support/seed";
import { fakeGemini } from "../support/fake-gemini";

type User = Awaited<ReturnType<typeof createUserWithApiKey>>;

let anna: User;
let bruno: User;
let carla: User;
let lexemeIds: Map<string, string>;

const NOW = new Date("2026-12-08T20:00:00Z");

const VERLASSEN_VERB = {
  present2sg: "verlässt",
  present3sg: "verlässt",
  preterite3sg: "verließ",
  participle: "verlassen",
  auxiliary: "haben",
  separablePrefix: null,
  verbClass: "strong",
};

const sense = (translations: string[], extra: Record<string, unknown> = {}) => ({
  translations,
  note: null,
  reflexive: "none",
  preposition: null,
  auxiliary: null,
  exampleDe: null,
  exampleEs: null,
  ...extra,
});

/** The AI's corrected verlassen: the two global senses plus «irse de». */
const reworkedVerlassen = (extraSenses: object[] = []) => ({
  analysis: "verlassen: abandonar, sich verlassen auf, irse de",
  entries: [
    {
      lemma: "verlassen",
      pos: "verb",
      noun: null,
      verb: VERLASSEN_VERB,
      adjective: null,
      senses: [
        sense(["abandonar", "dejar"], {
          exampleDe: "Er verlässt jeden Morgen um acht das Haus.",
          exampleEs: "Sale de casa cada mañana a las ocho.",
        }),
        sense(["confiar en"], {
          reflexive: "accusative",
          preposition: { word: "auf", case: "accusative" },
          exampleDe: "Ich verlasse mich auf dich.",
          exampleEs: "Confío en ti.",
        }),
        ...extraSenses,
      ],
    },
  ],
});

const IRSE_DE = sense(["irse de"], {
  exampleDe: "Sie hat die Firma letztes Jahr verlassen.",
  exampleEs: "Se fue de la empresa el año pasado.",
});

async function call(user: User, method: string, path: string, body?: unknown) {
  const res = await apiRequest(path, {
    method,
    headers: { ...user.headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
}

const rework = (user: User, lemma: string, comment: string | null = null) =>
  call(user, "POST", `/lexemes/${lexemeIds.get(lemma)}/override/ai`, { comment });
const getLexeme = (user: User, lemma: string) => call(user, "GET", `/lexemes/${lexemeIds.get(lemma)}`);
const reworkUsed = async (user: User) => (await aiQuota.summary(user.user.id)).functions.rework.used;
const translationsOf = (lexeme: any) => lexeme.senses.map((s: any) => s.translations);

async function patchOf(user: User, lemma: string) {
  const [row] = await db
    .select({ patch: userOverrides.patch })
    .from(userOverrides)
    .where(and(eq(userOverrides.userId, user.user.id), eq(userOverrides.lexemeId, lexemeIds.get(lemma)!)));
  return row?.patch ?? null;
}

beforeAll(async () => {
  await useFreshDatabase();
  anna = await createUserWithApiKey("Anna");
  bruno = await createUserWithApiKey("Bruno");
  carla = await createUserWithApiKey("Carla");
  ({ lexemeIds } = await seedLexemes());
});

beforeEach(() => {
  clock.now = () => NOW;
  fakeGemini.reset();
});

afterEach(async () => {
  clock.reset();
  fakeGemini.reset();
  await db.delete(aiBrake);
});

describe("AC-CORR-04: a new sense from the AI is private to its user", () => {
  test("POST /override/ai creates «irse de» as a private sense with the shape of override-ai.json", async () => {
    fakeGemini.respondWith(reworkedVerlassen([IRSE_DE]));
    // apiRequest compares every key with specs/ejemplos-api/override-ai.json
    const res = await rework(anna, "verlassen", "también significa irse de un sitio");
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Override saved");
    expect(res.body.data.overridden).toBe(true);
    expect(translationsOf(res.body.data)).toEqual([["abandonar", "dejar"], ["confiar en"], ["irse de"]]);
    expect(res.body.data.senses.map((s: any) => s.private)).toEqual([false, false, true]);
    expect(res.body.data.senses[2].order).toBe(2);

    const [request] = fakeGemini.calls;
    expect(String(request!.contents)).toContain("también significa irse de un sitio");
    expect(String(request!.contents)).toContain("confiar en");

    const [row] = await db.select().from(senses).where(eq(senses.id, res.body.data.senses[2].id));
    expect(row!.ownerUserId).toBe(anna.user.id);
  });

  test("A sees the private sense in the dictionary; B does not", async () => {
    const forAnna = await getLexeme(anna, "verlassen");
    expect(forAnna.body.data.overridden).toBe(true);
    expect(translationsOf(forAnna.body.data)).toContainEqual(["irse de"]);

    const forBruno = await getLexeme(bruno, "verlassen");
    expect(forBruno.body.data.overridden).toBe(false);
    expect(translationsOf(forBruno.body.data)).toEqual([["abandonar", "dejar"], ["confiar en"]]);

    const search = await call(bruno, "GET", "/words/search?q=irse");
    expect(search.body.data.lexemes.some((l: any) => l.lemma === "verlassen")).toBe(false);
  });

  test("changed translations of an existing sense go to the patch, not to the global row", async () => {
    fakeGemini.respondWith({
      analysis: "",
      entries: [
        {
          lemma: "Arzt",
          pos: "noun",
          noun: { gender: "r", plural: "Ärzte", genitiveSingular: "Arztes", number: "both", nDeclension: false },
          verb: null,
          adjective: null,
          senses: [sense(["médico", "doctor", "facultativo"])],
        },
      ],
    });
    const res = await rework(anna, "Arzt");
    expect(res.status).toBe(200);
    expect(res.body.data.overridden).toBe(true);
    expect(translationsOf(res.body.data)).toEqual([["médico", "doctor", "facultativo"]]);
    const patch = (await patchOf(anna, "Arzt")) as any;
    expect(Object.values(patch.senses)).toEqual([{ translations: ["médico", "doctor", "facultativo"] }]);
    expect(translationsOf((await getLexeme(bruno, "Arzt")).body.data)).toEqual([["médico", "doctor"]]);
  });

  test("with no difference the lexeme comes back unchanged", async () => {
    fakeGemini.respondWith(reworkedVerlassen());
    const res = await rework(carla, "verlassen");
    expect(res.status).toBe(200);
    expect(res.body.data.overridden).toBe(false);
    expect(await patchOf(carla, "verlassen")).toBeNull();
  });

  test("an answer without a valid entry twice is 502 AI_BAD_RESPONSE and gives the unit back", async () => {
    const before = await reworkUsed(carla);
    fakeGemini.respondWith({ analysis: "", entries: [] });
    const res = await rework(carla, "verlassen");
    expect(res.status).toBe(502);
    expect(res.body.code).toBe("AI_BAD_RESPONSE");
    expect(fakeGemini.calls).toHaveLength(2);
    expect(await reworkUsed(carla)).toBe(before);
  });

  test("an unknown lexeme answers 404 without calling Gemini", async () => {
    const res = await call(anna, "POST", "/lexemes/00000000-0000-4000-8000-000000000000/override/ai", { comment: null });
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
    expect(fakeGemini.calls).toHaveLength(0);
  });
});

describe("AC-CORR-05: rework quota and global brake", () => {
  test("each call spends one rework unit", async () => {
    fakeGemini.respondWith(reworkedVerlassen());
    const before = await reworkUsed(bruno);
    expect((await rework(bruno, "verlassen")).status).toBe(200);
    expect(await reworkUsed(bruno)).toBe(before + 1);
  });

  test("with the quota spent it answers 429 QUOTA_EXCEEDED without calling Gemini", async () => {
    await db
      .update(aiUsage)
      .set({ count: DAILY_QUOTAS.rework })
      .where(and(eq(aiUsage.userId, bruno.user.id), eq(aiUsage.day, quotaDay(NOW)), eq(aiUsage.function, "rework")));
    const res = await rework(bruno, "verlassen");
    expect(res.status).toBe(429);
    expect(res.body.code).toBe("QUOTA_EXCEEDED");
    expect(fakeGemini.calls).toHaveLength(0);
  });

  test("with the global brake it answers 503 AI_UNAVAILABLE without calling Gemini or spending", async () => {
    await db.insert(aiBrake).values({ id: 1, unavailableUntil: nextQuotaReset(NOW) });
    const before = await reworkUsed(carla);
    const res = await rework(carla, "verlassen");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("AI_UNAVAILABLE");
    expect(fakeGemini.calls).toHaveLength(0);
    expect(await reworkUsed(carla)).toBe(before);
  });
});

describe("AC-CORR-06: DELETE keeps the private senses a collection uses", () => {
  test("returns the global version; the sense in a collection stays there, the other is deleted", async () => {
    const [irseDe] = (await getLexeme(anna, "verlassen")).body.data.senses.filter((s: any) => s.private);
    const collectionId = (await createCollection(anna.user.id, "Verben", [irseDe.id])).id;

    fakeGemini.respondWith(
      reworkedVerlassen([IRSE_DE, sense(["salir de"], { reflexive: "accusative", note: "con un lugar" })]),
    );
    const reworked = await rework(anna, "verlassen");
    expect(reworked.status).toBe(200);
    const salirDe = reworked.body.data.senses.find((s: any) => s.translations[0] === "salir de");
    expect(salirDe.private).toBe(true);
    // «irse de» matched the existing private sense: no duplicate
    expect(reworked.body.data.senses.filter((s: any) => s.translations[0] === "irse de")).toHaveLength(1);

    const res = await call(anna, "DELETE", `/lexemes/${lexemeIds.get("verlassen")}/override`);
    expect(res.status).toBe(200);
    expect(res.body.data.overridden).toBe(false);
    expect(translationsOf(res.body.data)).toEqual([["abandonar", "dejar"], ["confiar en"], ["irse de"]]);
    expect(await patchOf(anna, "verlassen")).toBeNull();
    expect(await db.select().from(senses).where(eq(senses.id, salirDe.id))).toHaveLength(0);

    const collection = await call(anna, "GET", `/collections/${collectionId}`);
    expect(collection.body.data.items.map((item: any) => item.sense.id)).toEqual([irseDe.id]);
  });
});
