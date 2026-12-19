// node tools/test_generator.mjs : checks the "Only my topics" match against every bank.
import fs from "node:fs";
import * as G from "../js/generator.js";
const root = new URL("..", import.meta.url);
let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.error("FAIL", msg); } };
const A = { id: "q1", m: 3, t: ["A", "B", "C"], parts: [{ k: "a", m: 1, t: ["A"] }, { k: "b", m: 2, t: ["B", "C"] }] };
const B = { id: "q2", m: 1, t: ["A"] };
ok(!G.topicMatch(A, { A: 1 }, G.ONLY_SELECTED), "A+B+C question must not match when only A is selected");
ok(G.topicMatch(B, { A: 1 }, G.ONLY_SELECTED), "A-only question must match when A is selected");
ok(G.topicMatch(A, { A: 1, B: 1, C: 1 }, G.ONLY_SELECTED), "A+B+C question matches when all three are selected");
ok(G.topicMatch(A, { A: 1 }, 0.01), "looser match still finds the mixed question");
for (const s of JSON.parse(fs.readFileSync(new URL("data/subjects.json", root)))) {
  const bank = JSON.parse(fs.readFileSync(new URL(s.bank, root)));
  G.setCategories(bank);
  // the topic with the most single-topic questions
  const n = {};
  for (const it of bank.items) { const tags = [...new Set(it.parts ? it.parts.flatMap((x) => x.t) : it.t)]; if (tags.length === 1 && tags[0] !== "OUT") n[tags[0]] = (n[tags[0]] || 0) + 1; }
  const t = Object.entries(n).sort((a, b) => b[1] - a[1])[0][0];
  const topics = { [t]: 1 };
  const targets = Object.fromEntries(G.CATEGORIES.map((c) => [c.key, 10]));
  const p = G.generate(bank, { topics, targets, includeOld: true, minShare: G.ONLY_SELECTED, seed: "TEST" });
  const idx = G.itemIndex(bank);
  const pure = p.entries.every((e) => { const it = idx[e.id]; return (it.parts ? it.parts.flatMap((x) => x.t) : it.t).every((x) => x === t); });
  ok(p.entries.length > 0, `${s.id}: strict paper on ${t} is empty`);
  ok(pure, `${s.id}: strict paper on ${t} contains another topic`);
  console.log(`${s.id}: ${p.entries.length} questions on ${t} only, pure=${pure}`);
}

// ---- study progress: review queue, merge, mixed order, topic stats, progress file ----
const P = await import("../js/progress.js");
{
  const D = P.DAY, rec = {};
  let e = P.recordAnswer(rec, "a", true, 0);
  ok(e.ok === 1 && e.st === undefined && !P.inQueue(e), "a first-time right answer does not join the review queue");
  e = P.recordAnswer(rec, "b", false, 0);
  ok(e.st === 0 && e.due === D, "a wrong answer is due after 1 day");
  ok(P.dueIds(rec, D - 1).length === 0 && P.dueIds(rec, D).join() === "b", "due exactly when the day has passed");
  ok(P.nextDue(rec, 0) === D && P.nextDue(rec, D) === null, "nextDue reports the next waiting question");
  e = P.recordAnswer(rec, "b", true, D);
  ok(e.st === 1 && e.due === D + 3 * D, "right at the first review: back after 3 days");
  e = P.recordAnswer(rec, "b", true, 4 * D);
  ok(e.st === 2 && e.due === 4 * D + 7 * D, "right at the second review: back after 7 days");
  e = P.recordAnswer(rec, "b", false, 11 * D);
  ok(e.st === 0 && e.due === 12 * D, "wrong during review: starts again at 1 day");
  P.recordAnswer(rec, "b", true, 12 * D); P.recordAnswer(rec, "b", true, 15 * D);
  e = P.recordAnswer(rec, "b", true, 22 * D);
  ok(!P.inQueue(e) && e.ok === 1 && e.n === 7, "right three reviews running: leaves the queue");
  const m = P.migrate({ x: 1, y: 0 });
  ok(m.x.ok === 1 && !P.inQueue(m.x) && P.isDue(m.y, 1), "old right/wrong records migrate; old wrong ones are due now");
  const merged = P.mergeRecords({ p: { ok: 1, t: 5, n: 1 }, q: { ok: 0, t: 9, n: 2, st: 0, due: 99 } },
    { p: { ok: 0, t: 7, n: 3, st: 0, due: 50 }, q: { ok: 1, t: 2, n: 1 }, r: { ok: 1, t: 1, n: 1 }, bad: { ok: "yes" }, worse: null });
  ok(merged.p.ok === 0 && merged.p.due === 50 && merged.q.ok === 0 && merged.r.ok === 1 && !("bad" in merged) && !("worse" in merged), "merge keeps the later try and drops malformed entries");
  const items = [];
  for (let i = 0; i < 30; i++) items.push({ id: "A" + i, t: ["A"] });
  for (let i = 0; i < 3; i++) items.push({ id: "B" + i, t: ["B"] }, { id: "C" + i, t: ["C"] });
  const mixed = P.interleave(items, (it) => it.t[0], G.rng("MIX"), 9);
  const per = (k) => mixed.filter((it) => it.t[0] === k).length;
  ok(mixed.length === 9 && per("A") === 3 && per("B") === 3 && per("C") === 3, "mixed order deals topics evenly even when one is far bigger");
  ok(mixed.every((it, i) => !i || it.t[0] !== mixed[i - 1].t[0]), "mixed order never puts the same topic twice running while others remain");
  const all = P.interleave(items, (it) => it.t[0], G.rng("MIX2"), 0);
  ok(all.length === items.length && new Set(all.map((it) => it.id)).size === items.length, "mixed order with no limit uses every question once");
  const st = P.topicStats([{ id: "1", t: ["A"] }, { id: "2", t: ["A", "B"] }, { id: "3", t: ["B"] }, { id: "4", t: ["C"] }],
    { 1: { ok: 1, t: 1, n: 1 }, 2: { ok: 0, t: 1, n: 1, st: 0, due: 5 }, 3: { ok: 0, t: 1, n: 1, st: 0, due: 50 } }, 10);
  ok(st.map((s) => s.code).join() === "B,A,C" && st[0].right === 0 && st[0].due === 1 && st[0].waiting === 1 && st[1].right === 1 && st[2].done === 0, "topic stats: weakest first, not started last");
  const file = JSON.stringify(P.buildExport({ "physics-hl": { record: rec, exclusions: [] } }, 0));
  ok(P.parseImport(file).subjects["physics-hl"].record.b.n === 7, "a saved progress file reads back");
  let threw = 0;
  for (const bad of ["nope", "{}", JSON.stringify({ app: P.FILE_APP, version: 2, subjects: {} })]) try { P.parseImport(bad); } catch { threw++; }
  ok(threw === 3, "files that aren't progress files are refused");
  ok(P.mergeExclusions([{ code: "x", ids: [] }], [{ code: "x", ids: [] }, { code: "y", ids: ["1"] }, { nope: 1 }]).length === 2, "exclusion lists merge without duplicates");
  console.log("progress: review queue, merge, mixed order, topic stats, file format checked");
}
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);
