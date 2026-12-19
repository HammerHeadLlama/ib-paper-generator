// Progress: per-topic accuracy, weakest first, plus saving progress to a file and loading it back.
import * as G from "./generator.js";
import * as P from "./progress.js";
import { $, state, store, esc, topicName, progress, saveProgress, inDays, answerable, changed } from "./core.js";
import { practiseTopic, dueCount } from "./tab-practice.js";

const ANY = "ALL";
export function initProgress(goto) {
  $("pg-cat").onchange = refreshProgress;
  $("pg-table").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-pg-topic]");
    if (!b) return;
    practiseTopic(b.dataset.pgTopic, $("pg-cat").value);
    goto("practice");
  });
  $("pg-export").onclick = exportFile;
  $("pg-import").onchange = async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (f) importText(await f.text());
  };
}
export function resetProgress() {
  const b = state.bank;
  const cats = G.CATEGORIES.filter((c) => b.items.some((it) => G.categoryOf(it) === c.key));
  $("pg-cat").innerHTML = (cats.length > 1 ? `<option value="${ANY}">Every paper type</option>` : "") + cats.map((c) => `<option value="${c.key}">${esc(c.label)}</option>`).join("");
  $("pg-msg").textContent = "";
}
export function refreshBadge() {
  const n = dueCount();
  $("due-badge").hidden = !n;
  $("due-badge").textContent = n;
  $("due-badge").title = `${n} due for review`;
}
export function refreshProgress() {
  if (!state.bank) return;
  refreshBadge();
  const b = state.bank, rec = progress(), now = Date.now(), cat = $("pg-cat").value;
  const items = b.items.filter((it) => (cat === ANY || G.categoryOf(it) === cat) && answerable(it));
  const ids = new Set(items.map((it) => it.id));
  const mine = Object.entries(rec).filter(([id]) => ids.has(id)).map(([, e]) => e);
  const right = mine.filter((e) => e.ok).length, due = mine.filter((e) => P.isDue(e, now)).length, waiting = mine.filter((e) => P.inQueue(e)).length - due;
  $("pg-summary").innerHTML = `<div class="tot"><b>${esc(b.subject)}</b></div><div class="tot"><b>Answered</b>: ${mine.length} of ${items.length}</div>` +
    `<div class="tot ${mine.length ? (right / mine.length >= 0.7 ? "ok" : "short") : ""}"><b>Right at last try</b>: ${right}${mine.length ? ` (${Math.round((100 * right) / mine.length)}%)` : ""}</div>` +
    `<div class="tot"><b>Due for review</b>: ${due}</div><div class="tot"><b>Coming back later</b>: ${waiting}</div>`;
  const later = P.nextDue(rec, now);
  $("pg-due").textContent = due ? `${due} question${due === 1 ? " is" : "s are"} due today: open Practise and press "Review them now".`
    : later ? `Nothing is due today. The next question comes back ${inDays(later, now)}.` : "";
  const stats = P.topicStats(items, rec, now).filter((s) => s.code !== "OUT");
  if (!mine.length) { $("pg-table").innerHTML = `<p class="hint">Nothing answered yet. Practise some questions or sit a mock exam and your topics appear here.</p>`; return; }
  $("pg-table").innerHTML = `<table class="xtable pgt"><thead><tr><th>Topic</th><th>Right</th><th>Answered</th><th>Due</th><th></th></tr></thead><tbody>` +
    stats.map((s) => {
      const pct = s.done ? Math.round((100 * s.right) / s.done) : null;
      const cls = pct === null ? "" : pct >= 70 ? "ok" : pct >= 40 ? "mid" : "bad";
      return `<tr><td><b>${esc(s.code)}</b> ${esc(topicName(s.code))}</td>
        <td>${pct === null ? `<span class="hint">not started</span>` : `<span class="pg-bar ${cls}" role="img" aria-label="${pct}% right"><i style="width:${pct}%"></i></span> ${pct}% <span class="hint">(${s.right}/${s.done})</span>`}</td>
        <td>${s.done} of ${s.total}</td><td>${s.due || ""}${s.waiting ? ` <span class="hint">+${s.waiting} later</span>` : ""}</td>
        <td><button class="btn small" data-pg-topic="${esc(s.code)}" aria-label="Practise ${esc(s.code)} ${esc(topicName(s.code))}">Practise</button></td></tr>`;
    }).join("") + `</tbody></table>`;
}

// ---------------- progress file ----------------
function exportFile() {
  const subjects = {};
  for (const s of state.subjects) {
    const record = progress(s.id), exclusions = store.get("excl:" + s.id, []);
    if (Object.keys(record).length || exclusions.length) subjects[s.id] = { record, exclusions };
  }
  if (!Object.keys(subjects).length) { $("pg-msg").innerHTML = `<span class="warn">Nothing to save yet.</span>`; return; }
  const now = Date.now();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(P.buildExport(subjects, now))], { type: "application/json" }));
  a.download = `ib-practice-progress-${new Date(now).toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  const n = Object.values(subjects).reduce((t, s) => t + Object.keys(s.record).length, 0);
  $("pg-msg").innerHTML = `<span class="ok">Saved ${esc(a.download)} to your downloads.</span> ${n} answered question${n === 1 ? "" : "s"} across ${Object.keys(subjects).length} subject${Object.keys(subjects).length === 1 ? "" : "s"}.`;
}
export function importText(text) {
  let file, found = 0;
  try { file = P.parseImport(text); } catch (err) { $("pg-msg").innerHTML = `<span class="warn">${esc(err.message)}</span>`; return false; }
  const lines = [];
  for (const s of state.subjects) {
    const inc = file.subjects[s.id];
    if (!inc || typeof inc !== "object") continue;
    found++;
    const before = progress(s.id), after = P.mergeRecords(before, inc.record);
    const changedN = Object.keys(after).filter((id) => !before[id] || before[id].t !== after[id].t).length;
    saveProgress(after, s.id);
    const ex0 = store.get("excl:" + s.id, []), ex1 = P.mergeExclusions(ex0, inc.exclusions);
    if (ex1.length !== ex0.length) store.set("excl:" + s.id, ex1);
    if (changedN || ex1.length !== ex0.length) lines.push(`${esc(s.name)}: ${changedN} question${changedN === 1 ? "" : "s"} added or updated${ex1.length !== ex0.length ? `, ${ex1.length - ex0.length} excluded paper${ex1.length - ex0.length === 1 ? "" : "s"} added` : ""}`);
  }
  $("pg-msg").innerHTML = lines.length ? `<span class="ok">Progress loaded.</span> ${lines.join("; ")}.`
    : found ? `<span class="ok">Nothing new in that file.</span> Everything in it is already here.` : `<span class="warn">That file has no progress for these subjects.</span>`;
  changed();
  return found > 0;
}
