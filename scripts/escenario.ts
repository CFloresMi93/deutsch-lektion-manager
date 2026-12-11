// Automatic scenario (`bun run escenario`, specs/diccionario-colecciones.md AC-DICC-11):
// in-memory PGlite, fake Gemini, no network. Seeds two users and the v2 test vocabulary
// (without «verlassen», which comes from the fake Gemini), then walks the v2 dictionary
// and collections flow, the P2 community flow, the P5 AI collection job
// (specs/colecciones-ia.md AC-COLIA-10), the P8 expand job (AC-AMPLIAR-11), the P6 sentence bank
// (specs/frases.md AC-FRASES-11) and the P7 minichat translation with its cache
// (specs/minichat.md) over HTTP (app.request) and prints
// OK/FALLO per step. Exits 0 only if every step passes.
import { call } from "./support/offline-app";
import { createUser } from "../tests/support/auth";
import { seedLexemes } from "../tests/support/seed";
import { fakeGemini } from "../tests/support/fake-gemini";
import { SEED_LEXEMES } from "../tests/fixtures/lexemes";
import { collectionAnswer, medicalEntries, moreMedicalEntries } from "../tests/support/collection-ai";
import evals from "../evals/enrich.json";
import { COLLECTION_SYSTEM_INSTRUCTION } from "../src/ai/prompts/collection";
import { EXPAND_SYSTEM_INSTRUCTION } from "../src/ai/prompts/expand";
import { sentenceCalls, sentencesAnswer } from "../tests/support/sentence-ai";
import { jobWorker } from "../src/ai/jobs/worker";
import { chatCalls, TRANSLATE_TEXT, TRANSLATION } from "../tests/support/chat-ai";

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

const COLLECTION = "Ir al médico";
const VOCABULARY = SEED_LEXEMES.filter((l) => l.lemma !== "verlassen");

await step("sembrar dos usuarios y el vocabulario de prueba (sin verlassen)", async () => {
  ctx.ids = (await seedLexemes(VOCABULARY)).senseIds;
  ctx.anna = await createUser("Anna", "anna@escenario.local");
  ctx.ben = await createUser("Ben", "ben@escenario.local");
  const pos = new Set(VOCABULARY.map((l) => l.pos));
  return `${VOCABULARY.length} lexemas, ${ctx.ids.size} sentidos, clases: ${[...pos].join(", ")}`;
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

await step("buscar verlassen: el diccionario aún no la tiene", async () => {
  const res = await call("GET", "/words/search?q=verlassen", { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  if (res.body.data.lexemes.length !== 0) throw new Error(`${res.body.data.lexemes.length} lexemas`);
});

await step("enriquecer verlassen con el Gemini falso", async () => {
  const verlassen = evals.cases.find((c) => c.input === "verlassen");
  if (!verlassen) throw new Error("evals/enrich.json no tiene verlassen");
  fakeGemini.respondWith(verlassen.correct);
  const res = await call("POST", "/words/enrich", {
    headers: ctx.annaHeaders,
    body: { word: "verlassen", context: null },
  });
  expectStatus(res, 200);
  if (res.body.data.source !== "ai") throw new Error(`source=${res.body.data.source}`);
  if (fakeGemini.calls.length !== 1) throw new Error(`${fakeGemini.calls.length} llamadas a Gemini`);
  const lexeme = res.body.data.lexemes.find((l: any) => l.lemma === "verlassen");
  if (!lexeme) throw new Error("no devuelve el lexema verlassen");
  ctx.verlassenId = lexeme.id;
  return `source: ai, ${fakeGemini.calls.length} llamada`;
});

await step("ver los dos sentidos de verlassen", async () => {
  const res = await call("GET", `/lexemes/${ctx.verlassenId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const senses = res.body.data.senses as Array<{ id: string; translations: string[] }>;
  if (senses.length !== 2) throw new Error(`${senses.length} sentidos`);
  const trust = senses.find((s) => s.translations.includes("confiar en"));
  if (!trust) throw new Error(`sin «confiar en»: ${senses.map((s) => s.translations.join("/")).join(", ")}`);
  ctx.trustSenseId = trust.id;
  const again = await call("POST", "/words/enrich", {
    headers: ctx.annaHeaders,
    body: { word: "verlassen", context: null },
  });
  expectStatus(again, 200);
  if (again.body.data.source !== "database" || fakeGemini.calls.length !== 1) {
    throw new Error(`segunda petición: source=${again.body.data.source}, llamadas=${fakeGemini.calls.length}`);
  }
  fakeGemini.reset();
  return senses.map((s) => `«${s.translations.join(", ")}»`).join(" y ") + "; la segunda petición sale de la base";
});

await step("buscar médico: encuentra Arzt", async () => {
  const res = await call("GET", "/words/search?q=medico", { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const arzt = res.body.data.lexemes.find((l: any) => l.lemma === "Arzt");
  if (!arzt) throw new Error(`lexemas: ${res.body.data.lexemes.map((l: any) => l.lemma).join(", ")}`);
  ctx.arztSenseId = arzt.senses[0].id;
});

await step(`crear la colección «${COLLECTION}»`, async () => {
  const res = await call("POST", "/collections", {
    headers: ctx.annaHeaders,
    body: { name: COLLECTION, description: "Vocabulario para la consulta" },
  });
  expectStatus(res, 201);
  ctx.collectionId = res.body.data.collection.id;
  return `id ${ctx.collectionId}`;
});

await step("añadir «confiar en» y Arzt", async () => {
  const senseIds = [ctx.trustSenseId, ctx.arztSenseId];
  const res = await call("POST", `/collections/${ctx.collectionId}/items`, {
    headers: ctx.annaHeaders,
    body: { senseIds },
  });
  expectStatus(res, 200);
  const added = res.body.data.items.map((i: any) => i.sense.id);
  if (JSON.stringify(added) !== JSON.stringify(senseIds)) throw new Error(`añadidos ${added.length}`);
  return "2 sentidos";
});

const describeItems = (items: any[]) =>
  items.map((i) => `${i.lexeme.lemma} «${i.sense.translations[0]}»`).join(", ");

await step("leer con GET /collections/:id", async () => {
  const res = await call("GET", `/collections/${ctx.collectionId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const items = res.body.data.items as any[];
  const got = items.map((i) => i.sense.id);
  if (JSON.stringify(got) !== JSON.stringify([ctx.trustSenseId, ctx.arztSenseId])) {
    throw new Error(`items: ${describeItems(items)}`);
  }
  if (res.body.data.collection.wordCount !== 2) throw new Error(`wordCount=${res.body.data.collection.wordCount}`);
  return describeItems(items);
});

await step("leer con GET /collections/items", async () => {
  const res = await call("GET", `/collections/items?ids=${ctx.collectionId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const items = res.body.data.items as any[];
  if (items.length !== 2 || items.some((i) => i.collectionId !== ctx.collectionId)) {
    throw new Error(`items: ${JSON.stringify(items.map((i) => i.collectionId))}`);
  }
  return `${items.length} items con su collectionId`;
});

await step("quitar el sentido «confiar en»", async () => {
  const res = await call("DELETE", `/collections/${ctx.collectionId}/items/${ctx.trustSenseId}`, {
    headers: ctx.annaHeaders,
  });
  expectStatus(res, 200);
  if (res.body.data.removed !== true) throw new Error(`removed=${res.body.data.removed}`);
  const read = await call("GET", `/collections/${ctx.collectionId}`, { headers: ctx.annaHeaders });
  expectStatus(read, 200);
  if (read.body.data.items.length !== 1) throw new Error(`quedan ${read.body.data.items.length} items`);
  return `queda ${describeItems(read.body.data.items)}`;
});

await step("otro usuario lee la colección", async () => {
  const res = await call("GET", `/collections/${ctx.collectionId}`, { headers: ctx.benHeaders });
  expectStatus(res, 200);
  if (res.body.data.items.length !== 1) throw new Error(`Ben ve ${res.body.data.items.length} items`);
  return describeItems(res.body.data.items);
});

await step("otro usuario no puede escribir en ella", async () => {
  const add = await call("POST", `/collections/${ctx.collectionId}/items`, {
    headers: ctx.benHeaders,
    body: { senseIds: [ctx.trustSenseId] },
  });
  expectStatus(add, 404);
  const remove = await call("DELETE", `/collections/${ctx.collectionId}/items/${ctx.arztSenseId}`, {
    headers: ctx.benHeaders,
  });
  expectStatus(remove, 404);
  const rename = await call("PATCH", `/collections/${ctx.collectionId}`, {
    headers: ctx.benHeaders,
    body: { name: "Mía" },
  });
  expectStatus(rename, 404);
  const read = await call("GET", `/collections/${ctx.collectionId}`, { headers: ctx.annaHeaders });
  if (read.body.data.items.length !== 1 || read.body.data.collection.name !== COLLECTION) {
    throw new Error("la colección cambió");
  }
  return "añadir, quitar y renombrar → 404";
});

await step("la colección de un usuario no aparece como propia del otro", async () => {
  const res = await call("GET", "/collections", { headers: ctx.benHeaders });
  expectStatus(res, 200);
  if (res.body.data.some((c: any) => c.id === ctx.collectionId)) {
    throw new Error("Ben ve la colección de Anna como suya");
  }
});

// P2 demo (community): Ben finds Anna's collection, links it, sees it with
// owner: false in GET /collections and unlinks it.
const COMMUNITY_QUERY = `/collections/community?q=${encodeURIComponent("médico")}`;

await step("comunidad: buscar la colección de otro usuario", async () => {
  const res = await call("GET", COMMUNITY_QUERY, { headers: ctx.benHeaders });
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
  const community = await call("GET", COMMUNITY_QUERY, { headers: ctx.benHeaders });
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

// P5 demo (AI collection): Anna asks for «ir al médico» (10), the worker runs the
// job with the fake Gemini (one call, 13 entries), she polls GET /ai/jobs/:id until
// it is done and reads the new collection with GET /collections/:id.
const AI_TOPIC = "ir al médico";
const JOB_WAIT_MS = 10_000;

await step(`IA: pedir la colección «${AI_TOPIC}» (10)`, async () => {
  fakeGemini.reset();
  fakeGemini.respondWith(collectionAnswer(medicalEntries()));
  const res = await call("POST", "/ai/collections", {
    headers: ctx.annaHeaders,
    body: { topic: AI_TOPIC, size: 10 },
  });
  expectStatus(res, 202);
  ctx.aiJobId = res.body.data.jobId;
  if (typeof ctx.aiJobId !== "string") throw new Error("la respuesta no trae jobId");
  return `trabajo ${ctx.aiJobId}`;
});

await step("IA: esperar a que el trabajo termine", async () => {
  const deadline = Date.now() + JOB_WAIT_MS;
  let job: any;
  let polls = 0;
  do {
    if (polls++ > 0) await Bun.sleep(50);
    const res = await call("GET", `/ai/jobs/${ctx.aiJobId}`, { headers: ctx.annaHeaders });
    expectStatus(res, 200);
    job = res.body.data;
  } while ((job.status === "queued" || job.status === "running") && Date.now() < deadline);
  if (job.status !== "done") throw new Error(`status=${job.status}, error=${job.error}`);
  if (typeof job.collectionId !== "string") throw new Error("el trabajo terminado no trae collectionId");
  // Added senses also queue sentence jobs: count only the collection job's calls
  const collectionCalls = fakeGemini.callsWith(COLLECTION_SYSTEM_INSTRUCTION).length;
  if (collectionCalls !== 1) throw new Error(`${collectionCalls} llamadas a Gemini`);
  ctx.aiCollectionId = job.collectionId;
  return `done tras ${polls} consulta(s), 1 llamada a Gemini`;
});

await step("IA: leer la colección con GET /collections/:id", async () => {
  const res = await call("GET", `/collections/${ctx.aiCollectionId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const { collection, items } = res.body.data;
  if (collection.name !== "Ir al médico") throw new Error(`name=${collection.name}`);
  if (collection.owner !== true) throw new Error(`owner=${collection.owner}`);
  if (items.length !== 10 || collection.wordCount !== 10) {
    throw new Error(`${items.length} items, wordCount=${collection.wordCount}`);
  }
  fakeGemini.reset();
  return `«${collection.name}», ${items.length} palabras: ${items.slice(0, 3).map((i: any) => i.lexeme.lemma).join(", ")}…`;
});

// P8 demo (expand): Anna expands the AI collection by 10 (fake Gemini, 13 new
// entries), polls the job and reads the collection with the 10 new senses.
const EXPAND_SIZE = 10;

await step(`IA: ampliar la colección en ${EXPAND_SIZE}`, async () => {
  await jobWorker.idle(); // the sentence jobs of the created collection
  fakeGemini.reset();
  fakeGemini.respondWith({ entries: moreMedicalEntries() });
  const res = await call("POST", `/ai/collections/${ctx.aiCollectionId}/expand`, {
    headers: ctx.annaHeaders,
    body: { size: EXPAND_SIZE, hint: null },
  });
  expectStatus(res, 202);
  const jobId = res.body.data.jobId;
  if (typeof jobId !== "string") throw new Error("la respuesta no trae jobId");

  const deadline = Date.now() + JOB_WAIT_MS;
  let job: any;
  do {
    await Bun.sleep(50);
    const poll = await call("GET", `/ai/jobs/${jobId}`, { headers: ctx.annaHeaders });
    expectStatus(poll, 200);
    job = poll.body.data;
  } while ((job.status === "queued" || job.status === "running") && Date.now() < deadline);
  if (job.status !== "done") throw new Error(`status=${job.status}, error=${job.error}`);
  if (job.kind !== "expand" || job.collectionId !== ctx.aiCollectionId) {
    throw new Error(`kind=${job.kind}, collectionId=${job.collectionId}`);
  }
  if (job.addedCount !== EXPAND_SIZE) throw new Error(`addedCount=${job.addedCount}`);
  const expandCalls = fakeGemini.callsWith(EXPAND_SYSTEM_INSTRUCTION).length;
  if (expandCalls !== 1) throw new Error(`${expandCalls} llamadas a Gemini`);
  return `done, addedCount=${job.addedCount}, 1 llamada a Gemini`;
});

await step("IA: leer la colección ampliada con los 10 sentidos nuevos", async () => {
  const res = await call("GET", `/collections/${ctx.aiCollectionId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const { collection, items } = res.body.data;
  const total = 10 + EXPAND_SIZE;
  if (items.length !== total || collection.wordCount !== total) {
    throw new Error(`${items.length} items, wordCount=${collection.wordCount}`);
  }
  const added = new Set(moreMedicalEntries().slice(0, EXPAND_SIZE).map((entry) => entry.lemma));
  const found = items.filter((item: any) => added.has(item.lexeme.lemma));
  if (found.length !== EXPAND_SIZE) throw new Error(`${found.length} sentidos nuevos de ${EXPAND_SIZE}`);
  fakeGemini.reset();
  return `${items.length} palabras, nuevas: ${found.slice(0, 3).map((i: any) => i.lexeme.lemma).join(", ")}…`;
});

// P6 demo (sentence bank): Anna adds three senses to a new collection, the worker
// runs the sentences job with the fake Gemini and GET /sentences returns 3 per sense.
const SENTENCE_KEYS = ["Bus", "warten", "Zug"];
const SENTENCES_PER_SENSE = 3;

await step("frases: añadir Bus, warten y Zug a una colección nueva", async () => {
  await jobWorker.idle(); // earlier steps may still have jobs running
  fakeGemini.reset();
  fakeGemini.respondWith(sentencesAnswer);
  const created = await call("POST", "/collections", {
    headers: ctx.annaHeaders,
    body: { name: "En la estación", description: "Frases para practicar" },
  });
  expectStatus(created, 201);
  ctx.sentencesCollectionId = created.body.data.collection.id;
  ctx.sentenceSenseIds = SENTENCE_KEYS.map((key) => ctx.ids.get(key));
  const res = await call("POST", `/collections/${ctx.sentencesCollectionId}/items`, {
    headers: ctx.annaHeaders,
    body: { senseIds: ctx.sentenceSenseIds },
  });
  expectStatus(res, 200);
  return `${res.body.data.items.length} sentidos`;
});

await step("frases: esperar a que el trabajo de frases termine", async () => {
  await jobWorker.idle();
  const calls = sentenceCalls().length;
  if (calls !== 1) throw new Error(`${calls} llamadas de frases a Gemini`);
  return "1 llamada a Gemini para los 3 sentidos";
});

await step("frases: leer GET /sentences con 3 frases por sentido", async () => {
  const res = await call("GET", `/sentences?collectionIds=${ctx.sentencesCollectionId}`, { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  const { sentences, preparing } = res.body.data as { sentences: any[]; preparing: string[] };
  if (preparing.length !== 0) throw new Error(`preparing=${JSON.stringify(preparing)}`);
  const counts = SENTENCE_KEYS.map(
    (key, i) => [key, sentences.filter((s) => s.senseIds.includes(ctx.sentenceSenseIds[i])).length] as const,
  );
  const wrong = counts.filter(([, n]) => n !== SENTENCES_PER_SENSE);
  if (wrong.length > 0 || sentences.length !== SENTENCE_KEYS.length * SENTENCES_PER_SENSE) {
    throw new Error(`${sentences.length} frases: ${counts.map(([k, n]) => `${k}=${n}`).join(", ")}`);
  }
  if (sentenceCalls().length !== 1) throw new Error("GET /sentences llamó a Gemini");
  fakeGemini.reset();
  return `${counts.map(([k, n]) => `${k}: ${n}`).join(", ")}, sin IA; ej. «${sentences[0].de}»`;
});

// P7 demo (minichat): Anna translates the same sentence twice; the second answer
// comes from the cache, without Gemini and without spending chat quota.
async function chatQuotaUsed() {
  const res = await call("GET", "/ai/quota", { headers: ctx.annaHeaders });
  expectStatus(res, 200);
  return res.body.data.functions.chat.used as number;
}

async function translate() {
  const res = await call("POST", "/ai/chat", {
    headers: ctx.annaHeaders,
    body: { mode: "translate", text: TRANSLATE_TEXT, previous: null },
  });
  expectStatus(res, 200);
  return res.body.data;
}

await step(`minichat: traducir «${TRANSLATE_TEXT}»`, async () => {
  await jobWorker.idle();
  fakeGemini.reset();
  fakeGemini.respondWith(TRANSLATION);
  ctx.chatQuotaBefore = await chatQuotaUsed();
  const data = await translate();
  if (data.cached !== false) throw new Error(`cached=${data.cached}`);
  if (data.sourceLanguage !== "es") throw new Error(`sourceLanguage=${data.sourceLanguage}`);
  if (data.translation !== TRANSLATION.translation) throw new Error(`translation=${data.translation}`);
  if (chatCalls("translate").length !== 1) throw new Error(`${chatCalls("translate").length} llamadas a Gemini`);
  const used = await chatQuotaUsed();
  if (used !== ctx.chatQuotaBefore + 1) throw new Error(`cuota chat ${ctx.chatQuotaBefore} -> ${used}`);
  return `«${data.translation}», ${data.breakdown.length} palabras en el desglose`;
});

await step("minichat: la segunda vez sale de caché", async () => {
  const data = await translate();
  if (data.cached !== true) throw new Error(`cached=${data.cached}`);
  if (data.translation !== TRANSLATION.translation) throw new Error(`translation=${data.translation}`);
  if (chatCalls("translate").length !== 1) throw new Error("llamó otra vez a Gemini");
  const used = await chatQuotaUsed();
  if (used !== ctx.chatQuotaBefore + 1) throw new Error(`cuota chat ${ctx.chatQuotaBefore} -> ${used}`);
  fakeGemini.reset();
  return "cached: true, sin llamada a Gemini ni cuota";
});

console.log(failures === 0 ? "ESCENARIO OK" : `ESCENARIO FALLO (${failures} pasos)`);
process.exit(failures === 0 ? 0 : 1);
