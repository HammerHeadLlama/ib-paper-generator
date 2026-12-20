// Mock exam: a whole paper against a countdown, marked only at the end.
// Multiple choice is marked from the answer key; written answers are self-marked from the mark scheme.
import * as G from "./generator.js";
import { $, state, store, chips, esc, renderRegion, questionRegions, markschemeRegions, topicName, openViewer,
  recordResult, acceptedAnswers, answerable, changed } from "./core.js";

const LETTERS = ["A", "B", "C", "D"];
const PER_MARK = 1.5; // minutes a mark, used only when no paper of the type has a recorded time
let mock = null;      // { label, entries:[{id, parts}], picks:{i: letter}, end: ms, mins, started: ms }
let timer = null;
let drawing = 0;
let warned = false;

const cat = () => $("mk-cat").value;
const key = () => "mock:" + state.subjectId;
const item = (e) => G.itemIndex(state.bank)[e.id];
const usable = (it) => answerable(it) && state.files.has(it.qf) && (it.mcq || state.files.has(it.mf));
// Topics of the parts actually set (a mock can hold one part of a longer question).
function topicsOf(e) {
  const it = item(e), ks = it.parts ? G.entryParts(it, e) : null;
  return ks ? [...new Set(it.parts.filter((x) => ks.includes(x.k)).flatMap((x) => x.t))] : it.t;
}
const paperName = (it) => `${it.y} ${it.s} ${it.tz} Paper ${it.p} ${it.lv}`;

export function initMock() {
  $("mk-cat").onchange = () => { fillSources(); describe(); };
  $("mk-src").onchange = () => { defaults(); describe(); };
  $("mk-marks").onchange = () => { setPace(); describe(); };
  $("mk-mins").onchange = describe;
  $("mk-start").onclick = start;
  $("mk-finish").onclick = $("mk-finish2").onclick = () => finish(false);
  $("mk-again").onclick = () => { show("setup"); describe(); };
  $("mk-save").onclick = saveWritten;
  $("mk-resume-go").onclick = resume;
  $("mk-resume-drop").onclick = () => { store.set(key(), null); refreshMock(); };
  $("mk-paper").onclick = (ev) => {
    const b = ev.target.closest("[data-mk-opt]");
    if (!b || !mock) return;
    const i = b.dataset.i, same = mock.picks[i] === b.dataset.mkOpt;
    if (same) delete mock.picks[i]; else mock.picks[i] = b.dataset.mkOpt; // click again to clear
    b.parentElement.querySelectorAll("[data-mk-opt]").forEach((x) => { const on = !same && x === b; x.classList.toggle("picked", on); x.setAttribute("aria-pressed", on); });
    store.set(key(), mock);
    count();
  };
  $("mk-done-list").addEventListener("click", (ev) => {
    const v = ev.target.closest("[data-mk-view]");
    if (v && mock) { const i = +v.dataset.mkView; openViewer(mock.entries[i].id, mock.entries[i], `Question ${i + 1}`); }
  });
  $("mk-done-list").addEventListener("input", (ev) => { if (ev.target.matches("[data-mk-marks]")) total(); });
}

export function resetMock() {
  stopClock();
  mock = null; drawing++;
  const b = state.bank;
  const cats = G.CATEGORIES.filter((c) => b.items.some((it) => G.categoryOf(it) === c.key));
  $("mk-cat").innerHTML = cats.map((c) => `<option value="${c.key}">${esc(c.label)}</option>`).join("");
  show("setup");
  fillSources();
}
export function refreshMock() {
  if (!state.bank || !$("mk-setup") || $("mk-setup").hidden) return;
  const keep = $("mk-src").value;
  fillSources(keep);
  describe();
  const saved = store.get(key(), null);
  $("mk-resume").hidden = !saved || !state.files.size;
  if (saved) {
    const left = saved.end - Date.now();
    $("mk-resume-text").textContent = left > 0
      ? `You have a mock in progress: ${saved.label}, ${Math.ceil(left / 60000)} minute${Math.ceil(left / 60000) === 1 ? "" : "s"} left. The clock kept running.`
      : `Your mock (${saved.label}) ran out of time while you were away. Carry on to see it marked.`;
  }
}

// Real papers of the chosen type that are loaded, newest first.
function realPapers() {
  const by = new Map();
  for (const it of state.bank.items) {
    if (G.categoryOf(it) !== cat() || !usable(it)) continue;
    if (!by.has(it.qf)) by.set(it.qf, { qf: it.qf, label: paperName(it), y: it.y, s: it.s, items: [] });
    by.get(it.qf).items.push(it);
  }
  return [...by.values()].sort((a, c) => c.y - a.y || a.label.localeCompare(c.label));
}
function fillSources(keep) {
  const papers = realPapers();
  $("mk-src").innerHTML = `<option value="random">Random questions from the current syllabus</option>` +
    papers.map((p) => `<option value="${p.qf}">${esc(p.label)}</option>`).join("");
  if (keep && [...$("mk-src").options].some((o) => o.value === keep)) $("mk-src").value = keep;
  else defaults();
}
// One sitting: Papers 1A and 1B are separate booklets sat in one session, and each cover prints the time for both.
const sitting = (it) => `${it.y}|${it.s}|${it.tz}|${String(it.p).replace(/^(\d)[AB]$/, "$1")}`;
let sittingMarks = null; // sitting -> total marks of every question in it
function marksOfSitting(it) {
  if (!sittingMarks || sittingMarks.bank !== state.bank) {
    sittingMarks = { bank: state.bank, by: new Map() };
    for (const x of state.bank.items) if (x.m > 0) sittingMarks.by.set(sitting(x), (sittingMarks.by.get(sitting(x)) || 0) + x.m);
  }
  return sittingMarks.by.get(sitting(it)) || 0;
}
// Marks a candidate actually answers in the time printed on a paper, or 0 when the bank can't tell.
// Papers with a choice of questions count only when the cover says "answer N questions" and every question
// carries the same marks (Economics essays); other choice papers (options, mixed sections) are left out.
function answeredMarks(qf, it) {
  const f = state.bank.files[qf];
  if (!f.choice) return marksOfSitting(it);
  const ms = state.bank.items.filter((x) => x.qf === qf && x.m > 0).map((x) => x.m);
  return f.pick && ms.every((m) => m === ms[0]) ? Math.min(f.pick, ms.length) * ms[0] : 0;
}
// Minutes per mark for this paper type, from the times printed on real papers (the newest syllabus that has any).
function pace() {
  const b = state.bank, rates = { now: [], old: [] };
  const first = new Map();
  for (const it of b.items) if (G.categoryOf(it) === cat() && it.m > 0 && !first.has(it.qf)) first.set(it.qf, it);
  for (const [qf, it] of first) {
    const f = b.files[qf], m = answeredMarks(qf, it);
    if (f.mins && m >= 10) rates[!b.guideFirstExam || it.y >= b.guideFirstExam ? "now" : "old"].push(f.mins / m);
  }
  const list = (rates.now.length ? rates.now : rates.old).sort((x, y) => x - y);
  hasPace = list.length > 0;
  return hasPace ? list[Math.floor(list.length / 2)] : PER_MARK;
}
let hasPace = false;
let timeNote = "";
function defaults() {
  const src = $("mk-src").value, b = state.bank;
  if (src === "random") {
    const c = G.CATEGORIES.find((x) => x.key === cat());
    $("mk-marks").value = cat() === "MCQ" ? 40 : (c && c.def) || 30;
  } else {
    const p = realPapers().find((x) => String(x.qf) === src);
    $("mk-marks").value = p ? p.items.reduce((n, it) => n + it.m, 0) : 0;
    const f = p && b.files[p.qf];
    // the printed time covers the whole sitting; a part of it (1A without 1B, or with questions left out) gets its share
    const whole = p ? marksOfSitting(p.items[0]) : 0;
    if (f && f.mins && f.choice) {
      const n = answeredMarks(p.qf, p.items[0]);
      $("mk-mins").value = f.mins;
      timeNote = `On this paper you choose which questions to answer${n ? ` (${n} marks' worth)` : ""}. Every question is shown; the time is the ${f.mins} minutes printed on the paper, and only the questions you mark are counted.`;
      return;
    }
    if (f && f.mins && whole) {
      const mine = +$("mk-marks").value;
      $("mk-mins").value = Math.max(1, Math.round((f.mins * mine) / whole));
      timeNote = mine === whole ? `The time is the ${f.mins} minutes printed on this paper.` : `This paper allowed ${f.mins} minutes for ${whole} marks; the time is scaled to the ${mine} marks set here.`;
      return;
    }
  }
  setPace();
}
function setPace() {
  const r = pace();
  $("mk-mins").value = Math.max(1, Math.round((+$("mk-marks").value || 0) * r));
  timeNote = r === PER_MARK && !hasPace ? `No paper of this type has a usable printed time, so the time is ${PER_MARK} minutes a mark.` : `The time is ${Math.round(r * 100) / 100} minutes a mark, the pace of real papers of this type.`;
}
function describe() {
  const real = $("mk-src").value !== "random";
  $("mk-marks").disabled = real;
  $("mk-info").textContent = (real ? "The whole paper as it was set. " : "Questions are drawn at random from every topic. ") +
    timeNote + " You can change it.";
  $("mk-start").disabled = !state.files.size;
  $("mk-msg").textContent = state.files.size ? "" : "Load the past papers above first.";
}

function build() {
  const b = state.bank, src = $("mk-src").value;
  if (src !== "random") {
    const p = realPapers().find((x) => String(x.qf) === src);
    if (!p) return null;
    const left = b.items.filter((it) => it.qf === p.qf && G.categoryOf(it) === cat() && it.m > 0 && !answerable(it)).length;
    return { label: p.label, entries: p.items.map((it) => ({ id: it.id, parts: null })), left };
  }
  const topics = Object.fromEntries(b.topics.filter((t) => t.code !== "OUT").map((t) => [t.code, 1]));
  const marks = Math.max(1, +$("mk-marks").value || 0);
  const paper = G.generate(b, {
    topics, targets: { [cat()]: marks }, includeOld: false, minShare: G.ONLY_SELECTED, seed: G.randomSeed(),
    availableFiles: new Set(state.files.keys()), yearFrom: b.defaultYearFrom || 0,
    excludeIds: new Set(b.items.filter((it) => !usable(it)).map((it) => it.id)),
  });
  return { label: `Random ${marks}-mark paper`, entries: paper.entries, left: 0 };
}
function start() {
  const made = build();
  if (!made || !made.entries.length) { $("mk-msg").textContent = "No questions fit. Choose another paper or paper type."; return; }
  const mins = Math.max(1, +$("mk-mins").value || 1), now = Date.now();
  mock = { label: made.label, entries: made.entries, picks: {}, mins, started: now, end: now + mins * 60000, left: made.left };
  store.set(key(), mock);
  run();
}
function resume() {
  mock = store.get(key(), null);
  if (!mock) return refreshMock();
  mock.entries = mock.entries.filter((e) => item(e));
  if (mock.end <= Date.now()) return finish(true);
  run();
}

function show(which) {
  $("mk-setup").hidden = which !== "setup";
  $("mk-run").hidden = which !== "run";
  $("mk-done").hidden = which !== "done";
  if (which === "setup") refreshMock();
}
const marksOf = (e) => G.entryMarks(item(e), e);
async function run() {
  const my = ++drawing;
  warned = false;
  show("run");
  $("mk-paper").innerHTML = (mock.left ? `<p class="hint">${mock.left} question${mock.left === 1 ? "" : "s"} from this paper ${mock.left === 1 ? "has" : "have"} no published answer and ${mock.left === 1 ? "is" : "are"} left out.</p>` : "") +
    mock.entries.map((e, i) => {
      const it = item(e), m = marksOf(e);
      return `<div class="mk-q" data-i="${i}"><div class="pr-head"><span class="qn">Question ${i + 1}</span><span>[${m} mark${m === 1 ? "" : "s"}]</span>${it.bk ? `<span class="src">${esc(G.bookletName(state.bank))} allowed</span>` : ""}</div>
        <div class="pr-q" id="mk-q-${i}"><p class="hint">Loading the question…</p></div>
        ${it.mcq ? `<div class="pr-opts" role="group" aria-label="Your answer to question ${i + 1}">${LETTERS.map((l) => `<button class="btn pr-opt" data-mk-opt="${l}" data-i="${i}" aria-pressed="${mock.picks[i] === l}" aria-label="Answer ${l}">${l}</button>`).join("")}</div>` : `<p class="hint">Answer on paper. You mark it from the mark scheme when the time is up.</p>`}</div>`;
    }).join("");
  mock.entries.forEach((e, i) => { if (mock.picks[i]) $("mk-paper").querySelector(`[data-i="${i}"][data-mk-opt="${mock.picks[i]}"]`)?.classList.add("picked"); });
  count();
  tick();
  stopClock();
  timer = setInterval(tick, 500);
  for (let i = 0; i < mock.entries.length; i++) {
    const e = mock.entries[i], box = $("mk-q-" + i), cvs = [];
    try { for (const reg of questionRegions(item(e), e)) { const c = await renderRegion(item(e).qf, reg, 1.6); if (my !== drawing) return; if (c) cvs.push(c); } }
    catch (err) { if (my !== drawing) return; box.innerHTML = `<p class="hint">Couldn't show this question: ${esc(err.message)}.</p>`; continue; }
    if (my !== drawing) return;
    box.innerHTML = cvs.length ? "" : `<p class="hint">This question's paper isn't loaded.</p>`;
    cvs.forEach((c) => box.appendChild(c));
  }
}
function clockText(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(s % 60).padStart(2, "0");
}
function tick() {
  if (!mock) return;
  const left = mock.end - Date.now();
  $("mk-clock").textContent = clockText(left);
  $("mk-clock").classList.toggle("low", left <= 300000);
  if (left <= 300000 && left > 0 && !warned && mock.mins > 5) { warned = true; $("mk-say").textContent = "Five minutes left."; }
  if (left <= 0) finish(true);
}
function stopClock() { if (timer) clearInterval(timer); timer = null; }
function count() {
  const mcqs = mock.entries.filter((e) => item(e).mcq).length, done = Object.keys(mock.picks).length;
  $("mk-count").textContent = mcqs ? `${done} of ${mcqs} answered` : `${mock.entries.length} question${mock.entries.length === 1 ? "" : "s"}`;
}

// ---------------- marking ----------------
async function finish(timeUp) {
  if (!mock) return;
  if (!timeUp) {
    const blank = mock.entries.filter((e, i) => item(e).mcq && !mock.picks[i]).length;
    if (!confirm(blank ? `${blank} multiple-choice question${blank === 1 ? " is" : "s are"} unanswered. Finish and mark anyway?` : "Finish and mark the paper now?")) return;
  }
  stopClock();
  const my = ++drawing;
  const used = Math.min(mock.mins * 60000, Date.now() - mock.started);
  store.set(key(), null);
  // multiple choice: marked and recorded now. Unanswered ones score 0 but aren't recorded as wrong.
  mock.entries.forEach((e, i) => {
    const it = item(e);
    if (!it.mcq) return;
    e.ok = !!mock.picks[i] && acceptedAnswers(it).includes(mock.picks[i]);
    if (mock.picks[i]) recordResult(it.id, e.ok);
  });
  const written = mock.entries.some((e) => !item(e).mcq);
  $("mk-done-text").textContent = `${timeUp ? "Time is up. " : ""}${mock.label}. You used ${Math.max(1, Math.round(used / 60000))} of ${mock.mins} minutes.` +
    (written ? " Mark each written answer from its mark scheme and type the marks you earned." : "");
  $("mk-save").hidden = !written; $("mk-save").disabled = false; $("mk-saved").textContent = "";
  $("mk-done-list").innerHTML = mock.entries.map((e, i) => {
    const it = item(e), m = marksOf(e);
    const head = `<div class="pr-head"><span class="qn">Question ${i + 1}</span><span class="src">${esc(G.sourceLabel(it, e))}</span></div><div class="chips">${chips(topicsOf(e))}</div>`;
    if (it.mcq) {
      const acc = acceptedAnswers(it).join(" or "), pick = mock.picks[i];
      return `<div class="mk-q mk-row ${e.ok ? "ok" : "bad"}">${head}<p class="pr-result ${e.ok ? "ok" : "bad"}">${e.ok ? `Correct: ${esc(pick)}.` : pick ? `Wrong. You chose ${esc(pick)}; the answer is ${esc(acc)}.` : `Not answered. The answer is ${esc(acc)}.`}</p>
        <button class="btn small" data-mk-view="${i}">View the question</button></div>`;
    }
    return `<div class="mk-q">${head}<div class="pr-q pr-ms" id="mk-ms-${i}"><p class="hint">Loading the mark scheme…</p></div>
      <div class="row wrap"><label>Marks you earned <input type="number" min="0" max="${m}" step="1" data-mk-marks="${i}" inputmode="numeric" aria-label="Marks you earned on question ${i + 1}, out of ${m}"> out of ${m}</label>
      <button class="btn small" data-mk-view="${i}">View the question</button></div></div>`;
  }).join("");
  total();
  show("done");
  changed();
  $("mk-done-title").scrollIntoView({ block: "start" });
  for (let i = 0; i < mock.entries.length; i++) {
    const e = mock.entries[i], it = item(e);
    if (it.mcq) continue;
    const box = $("mk-ms-" + i), cvs = [];
    try { for (const reg of markschemeRegions(it, e)) { const c = await renderRegion(it.mf, reg, 1.6); if (my !== drawing) return; if (c) cvs.push(c); } }
    catch (err) { if (my !== drawing) return; box.innerHTML = `<p class="hint">Couldn't show the mark scheme: ${esc(err.message)}.</p>`; continue; }
    if (my !== drawing) return;
    box.innerHTML = cvs.length ? "" : `<p class="hint">Mark scheme not found.</p>`;
    cvs.forEach((c) => box.appendChild(c));
  }
}
function earned(i) {
  const el = $("mk-done-list").querySelector(`[data-mk-marks="${i}"]`);
  if (!el || el.value === "") return null;
  return Math.max(0, Math.min(marksOf(mock.entries[i]), Math.round(+el.value) || 0));
}
function total() {
  let got = 0, out = 0, unmarked = 0;
  const byTopic = {};
  mock.entries.forEach((e, i) => {
    const it = item(e), m = marksOf(e);
    const g = it.mcq ? (e.ok ? 1 : 0) : earned(i);
    if (g === null) { unmarked++; return; } // written and not marked yet (or not attempted): not counted
    out += m;
    got += g;
    for (const t of topicsOf(e)) { (byTopic[t] ??= [0, 0])[0] += g; byTopic[t][1] += m; }
  });
  $("mk-done-title").textContent = `You scored ${got} of ${out} marks (${out ? Math.round((100 * got) / out) : 0}%)` + (unmarked ? `. ${unmarked} written question${unmarked === 1 ? " has" : "s have"} no marks typed in and ${unmarked === 1 ? "is" : "are"} not counted` : "");
  let tbl = $("mk-topics");
  if (!tbl) { $("mk-done-list").insertAdjacentHTML("afterbegin", `<div id="mk-topics"></div>`); tbl = $("mk-topics"); }
  const rows = Object.entries(byTopic).sort((a, c) => a[1][0] / a[1][1] - c[1][0] / c[1][1]);
  tbl.innerHTML = rows.length ? `<table class="xtable"><thead><tr><th>Topic</th><th>Marks</th></tr></thead><tbody>${rows.map(([t, [a, c]]) => `<tr><td><b>${t === "OUT" ? "–" : esc(t)}</b> ${esc(t === "OUT" ? "not in syllabus" : topicName(t))}</td><td>${a} of ${c}</td></tr>`).join("")}</tbody></table>` : "";
}
// Written questions: a whole question with under half marks joins the review queue; half or more counts as right.
function saveWritten() {
  let n = 0;
  mock.entries.forEach((e, i) => {
    const it = item(e), g = it.mcq ? null : earned(i);
    if (g === null || !G.isWhole(it, e)) return;
    recordResult(it.id, g * 2 >= marksOf(e));
    n++;
  });
  $("mk-save").disabled = true;
  $("mk-saved").textContent = n ? `Saved ${n} written question${n === 1 ? "" : "s"} to your progress. Under half marks means it comes back for review tomorrow.` : "Type your marks first.";
  if (!n) $("mk-save").disabled = false;
  changed();
}
