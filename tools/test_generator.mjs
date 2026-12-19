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
console.log(fail ? `${fail} FAILED` : "all passed");
process.exit(fail ? 1 : 0);
