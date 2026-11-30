// Automatic scenario (`bun run escenario`): in-memory PGlite, no network. Seeds two
// users and words of every type, then walks the collections flow and the P2 community flow over HTTP
// (app.request) and prints OK/FALLO per step. Exits 0 only if every step passes.
import { call } from "./support/offline-app";
import { createUser } from "../tests/support/auth";
import { seedWords } from "../tests/support/seed";
import { SEED_WORDS } from "../tests/fixtures/words";

type Ctx = Record<string, any>;
const ctx: Ctx = {};
let failures = 0;

async function step(name: string, run: () => Promise<string | void>) {
  try {
    const detail = await run();
    console.log(`OK    ${name}${detail ? ` (${detail})` : ""}`);
  } catch (error) {
    failures++;
    console.log(`FALLO ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function expectStatus(res: { status: number; body: any }, expected: number) {
  if (res.status !== expected) {
    throw new Error(`HTTP ${res.status} (esperado ${expected}): ${JSON.stringify(res.body)}`);
  }
}

function wordsOf(data: Record<string, Array<{ word: string }>>) {
  return Object.values(data).flat().map((w) => w.word).sort();
}

await step("sembrar dos usuarios y palabras de todos los tipos", async () => {
  ctx.ids = await seedWords();
  ctx.anna = await createUser("Anna", "anna@escenario.local");
  ctx.ben = await createUser("Ben", "ben@escenario.local");
  const types = new Set(SEED_WORDS.map((w) => w.type));
  return `${ctx.ids.size} palabras, tipos: ${[...types].join(", ")}`;
});

for (const who of ["anna", "ben"] as const) {
  await step(`login de ${who}`, async () => {
    const { email, password } = ctx[who];
    const res = await call("POST", "/users/login", { body: { email, password } });
    expectStatus(res, 200);
    const apiKey = res.body?.data?.apiKey?.key;
    if (typeof apiKey !== "string" || !apiKey) throw new Error("la respuesta no trae apiKey.key");
    ctx[`${who}Headers`] = { "x-api-key": apiKey };
  });
}

await step("crear colección", async () => {
  const res = await call("POST", "/collections", {
    headers: ctx.annaHeaders,
    body: { name: "Verkehr", description: "Palabras de transporte" },
  });
  expectStatus(res, 201);
  ctx.collectionId = res.body.data.id;
  return `id ${ctx.collectionId}`;
});

const WORDS = ["Bahnhof", "Straßenbahn", "fahren", "mit", "schnell", "heute"];

await step("añadir palabras", async () => {
  const res = await call("POST", `/collections/${ctx.collectionId}/words`, {
    headers: ctx.annaHeaders,
    body: { wordId: WORDS.map((w) => ctx.ids.get(w)) },
  });
  expectStatus(res, 201);
  return `${WORDS.length} palabras`;
});

await step("leer palabras por colecciones", async () => {
  const res = await call("GET", `/words/by-collections?ids=${ctx.collectionId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const got = wordsOf(res.body.data);
  const want = [...WORDS].sort();
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`palabras ${got.join(", ")}`);
  return got.join(", ");
});

await step("la colección de un usuario no aparece como propia del otro", async () => {
  const res = await call("GET", "/collections", { headers: ctx.benHeaders });
  expectStatus(res, 200);
  if (res.body.data.some((c: any) => c.id === ctx.collectionId)) {
    throw new Error("Ben ve la colección de Anna como suya");
  }
});

await step("borrar una palabra", async () => {
  const res = await call("DELETE", "/collections/erase-word", {
    headers: ctx.annaHeaders,
    body: { collectionId: ctx.collectionId, wordId: ctx.ids.get("heute") },
  });
  expectStatus(res, 200);
  const after = await call("GET", `/words/by-collections?ids=${ctx.collectionId}`, { headers: ctx.annaHeaders });
  expectStatus(after, 200);
  const got = wordsOf(after.body.data);
  if (got.includes("heute") || got.length !== WORDS.length - 1) throw new Error(`quedan ${got.join(", ")}`);
  return `quedan ${got.length}`;
});

// P2 demo (community): Ben finds Anna's collection, links it, sees it with
// owner: false in GET /collections and unlinks it.
await step("comunidad: buscar la colección de otro usuario", async () => {
  const res = await call("GET", "/collections/community?q=verk", { headers: ctx.benHeaders });
  expectStatus(res, 200);
  const found = res.body.data.items.find((c: any) => c.id === ctx.collectionId);
  if (!found) throw new Error(`no aparece en la búsqueda: ${JSON.stringify(res.body.data)}`);
  if (found.saved !== false) throw new Error(`saved=${found.saved} antes de enlazar`);
  return `«${found.name}» de ${found.authorName}, ${found.wordCount} palabras, total ${res.body.data.total}`;
});

await step("comunidad: enlazar la colección", async () => {
  const res = await call("POST", `/collections/${ctx.collectionId}/save`, { headers: ctx.benHeaders });
  expectStatus(res, 200);
  if (res.body.data.owner !== false) throw new Error(`owner=${res.body.data.owner}`);
});

await step("comunidad: verla en GET /collections con owner: false", async () => {
  const res = await call("GET", "/collections", { headers: ctx.benHeaders });
  expectStatus(res, 200);
  const linked = res.body.data.find((c: any) => c.id === ctx.collectionId);
  if (!linked) throw new Error("la colección enlazada no aparece");
  if (linked.owner !== false) throw new Error(`owner=${linked.owner}`);
  const community = await call("GET", "/collections/community?q=verk", { headers: ctx.benHeaders });
  expectStatus(community, 200);
  const item = community.body.data.items.find((c: any) => c.id === ctx.collectionId);
  if (item?.saved !== true) throw new Error(`saved=${item?.saved} en community`);
  return `owner: false, autor ${linked.authorName}, saved: true`;
});

await step("comunidad: quitar el enlace", async () => {
  const res = await call("DELETE", `/collections/${ctx.collectionId}/save`, { headers: ctx.benHeaders });
  expectStatus(res, 200);
  const mine = await call("GET", "/collections", { headers: ctx.benHeaders });
  expectStatus(mine, 200);
  if (mine.body.data.some((c: any) => c.id === ctx.collectionId)) throw new Error("sigue en GET /collections de Ben");
  const annas = await call("GET", "/collections", { headers: ctx.annaHeaders });
  expectStatus(annas, 200);
  const original = annas.body.data.find((c: any) => c.id === ctx.collectionId);
  if (!original || original.owner !== true) throw new Error("la colección de Anna ya no está");
  return `la colección de Anna sigue con ${original.wordCount} palabras`;
});

console.log(failures === 0 ? "ESCENARIO OK" : `ESCENARIO FALLO (${failures} pasos)`);
process.exit(failures === 0 ? 0 : 1);
