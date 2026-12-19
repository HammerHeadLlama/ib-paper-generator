// Study progress: pure functions, no DOM. Works in the browser and in Node.
// A record maps question id -> { ok: 0|1 (last try), t: ms of the last try, n: tries,
//                                st: review stage (0, 1, 2), due: ms when it is next due }.
// st and due exist only while a question is in the review queue.

export const DAY = 86400000;
export const REVIEW_DAYS = [1, 3, 7]; // a wrong question returns after 1 day, then 3, then 7

// Record one try. Wrong: back to the start of the queue, due tomorrow.
// Right while in the queue: move one stage on; right at the last stage leaves the queue.
export function recordAnswer(rec, id, ok, now) {
  const e = rec[id] || { n: 0 };
  const out = { ok: ok ? 1 : 0, t: now, n: (e.n || 0) + 1 };
  if (!ok) { out.st = 0; out.due = now + REVIEW_DAYS[0] * DAY; }
  else if (e.st !== undefined) {
    const st = e.st + 1;
    if (st < REVIEW_DAYS.length) { out.st = st; out.due = now + REVIEW_DAYS[st] * DAY; }
  }
  rec[id] = out;
  return out;
}
export const inQueue = (e) => !!e && e.st !== undefined;
export const isDue = (e, now) => inQueue(e) && e.due <= now;
export function dueIds(rec, now) { return Object.keys(rec).filter((id) => isDue(rec[id], now)); }
// When the next queued question comes due (ms), or null when nothing is waiting.
export function nextDue(rec, now) {
  const later = Object.values(rec).filter((e) => inQueue(e) && e.due > now).map((e) => e.due);
  return later.length ? Math.min(...later) : null;
}

// The first version of Practise stored only id -> 1|0. Wrong ones go straight into the queue, due now.
export function migrate(old) {
  const rec = {};
  for (const [id, v] of Object.entries(old || {})) rec[id] = v ? { ok: 1, t: 0, n: 1 } : { ok: 0, t: 0, n: 1, st: 0, due: 0 };
  return rec;
}

// Two records of the same subject (this browser + an imported file): the later try of each question wins.
export function mergeRecords(mine, theirs) {
  const out = { ...mine };
  for (const [id, e] of Object.entries(theirs || {})) {
    if (!e || typeof e !== "object" || (e.ok !== 0 && e.ok !== 1)) continue;
    const clean = { ok: e.ok, t: +e.t || 0, n: Math.max(1, +e.n || 1) };
    if (Number.isInteger(e.st) && e.st >= 0 && e.st < REVIEW_DAYS.length && Number.isFinite(e.due)) { clean.st = e.st; clean.due = e.due; }
    if (!out[id] || clean.t > out[id].t) out[id] = clean;
  }
  return out;
}

// Mixed practice: deal the questions out topic by topic, so neighbouring questions come from
// different topics and a big topic can't crowd out a small one. `rand` is a 0..1 generator.
export function interleave(items, keyOf, rand, limit) {
  const shuffle = (a) => a.map((x) => [rand(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  const groups = new Map();
  for (const it of shuffle(items)) { const k = keyOf(it); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  let order = shuffle([...groups.keys()]);
  const out = [];
  const max = limit > 0 ? Math.min(limit, items.length) : items.length;
  let last = null;
  while (out.length < max) {
    order = order.filter((k) => groups.get(k).length);
    let round = shuffle(order);
    if (round.length > 1 && round[0] === last) round.push(round.shift()); // don't repeat a topic across rounds
    for (const k of round) { if (out.length >= max) break; out.push(groups.get(k).pop()); last = k; }
  }
  return out;
}

// Per-topic totals from the last try of every question, weakest topic first.
// A question tagged with two topics counts for both.
export function topicStats(items, rec, now) {
  const by = {};
  for (const it of items) {
    const e = rec[it.id];
    for (const t of it.t) {
      const s = (by[t] ??= { code: t, total: 0, done: 0, right: 0, due: 0, waiting: 0 });
      s.total++;
      if (!e) continue;
      s.done++; s.right += e.ok;
      if (isDue(e, now)) s.due++; else if (inQueue(e)) s.waiting++;
    }
  }
  return Object.values(by).sort((a, b) => {
    if (!a.done !== !b.done) return a.done ? -1 : 1;               // topics not started go last
    if (!a.done) return a.code.localeCompare(b.code, "en", { numeric: true });
    return a.right / a.done - b.right / b.done || b.done - a.done; // lowest accuracy first, then most answered
  });
}

// ---- progress file ----
export const FILE_APP = "ib-paper-generator-progress";
export function buildExport(subjects, now) { // subjects: { id: { record, exclusions } }
  return { app: FILE_APP, version: 1, exported: new Date(now).toISOString(), subjects };
}
export function parseImport(text) {
  let o;
  try { o = JSON.parse(text); } catch { throw new Error("That file isn't a progress file from this site."); }
  if (!o || o.app !== FILE_APP || typeof o.subjects !== "object" || !o.subjects) throw new Error("That file isn't a progress file from this site.");
  if (o.version !== 1) throw new Error("That progress file is from a newer version of this site.");
  return o;
}
// Exclusion lists [{label, code, ids}] joined without duplicates (same paper code = same entry).
export function mergeExclusions(mine, theirs) {
  const out = [...(mine || [])];
  const seen = new Set(out.map((x) => x.code));
  for (const x of theirs || []) if (x && typeof x.code === "string" && Array.isArray(x.ids) && !seen.has(x.code)) { seen.add(x.code); out.push(x); }
  return out;
}
