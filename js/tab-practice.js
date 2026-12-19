// Practise: one question at a time. Multiple choice: click A to D and see right or wrong straight away.
// Written questions: answer on paper, show the mark scheme, then say whether you got it.
import * as G from "./generator.js";
import * as P from "./progress.js";
import { $, state, store, chips, esc, renderRegion, questionRegions, markschemeRegions, topicGroups, syncGroupBoxes, topicName,
  progress, recordResult, inDays, acceptedAnswers, answerable, demandChip } from "./core.js";

let queue = [];      // items still to come, in order
let pos = 0;         // index of the question on screen
let answered = null; // letter chosen for the question on screen, or null
let session = [];    // [{id, pick, ok}] for this run
let drawing = 0;     // guards against a slow render landing on a later question

const LETTERS = ["A", "B", "C", "D"];
const cat = () => $("pr-cat").value;
const ANY = "ALL";    // "Any paper type"
const mcqItems = () => state.bank.items.filter((it) => cat() === ANY || G.categoryOf(it) === cat()); // every question of the chosen paper type
const loaded = (it) => state.files.has(it.qf) && (it.mcq || state.files.has(it.mf));
// Questions whose review day has come, of any paper type and topic, that can be shown right now.
function dueItems() {
  const idx = G.itemIndex(state.bank);
  return P.dueIds(progress(), Date.now()).map((id) => idx[id]).filter((it) => it && answerable(it) && loaded(it));
}
// What happens to a question after this try, in words.
function comesBack(e) { return e.st !== undefined ? `It comes back ${inDays(e.due)}.` : ""; }

export function initPractice() {
  const refilter = () => { syncGroupBoxes($("pr-topics"), "data-prg", "data-prt"); saveFilters(); showCount(); };
  $("pr-topics").onchange = (e) => {
    const g = e.target.dataset.prg;
    if (g !== undefined) document.querySelectorAll("[data-prt]").forEach((c) => { if (c.dataset.prt.split(".")[0] === g) c.checked = e.target.checked; });
    refilter();
  };
  ["pr-only", "pr-yfrom", "pr-yto", "pr-old", "pr-which", "pr-order", "pr-n", "pr-demand"].forEach((id) => ($(id).onchange = refilter));
  $("pr-due-go").onclick = () => begin(dueItems(), "random", 0);
  $("pr-cat").onchange = () => { store.set("prcat:" + state.subjectId, cat()); refilter(); };
  $("pr-t-all").onclick = () => { document.querySelectorAll("[data-prt]").forEach((c) => (c.checked = true)); refilter(); };
  $("pr-t-none").onclick = () => { document.querySelectorAll("[data-prt]").forEach((c) => (c.checked = false)); refilter(); };
  $("pr-start").onclick = start;
  $("pr-again").onclick = () => show("setup");
  $("pr-next").onclick = next;
  $("pr-skip").onclick = next;
  $("pr-end").onclick = finish;
  $("pr-opts").onclick = (e) => {
    const b = e.target.closest("[data-opt]");
    if (b) return answer(b.dataset.opt);
    if (e.target.closest("[data-reveal]")) return reveal();
    const s = e.target.closest("[data-self]");
    if (s) selfMark(s.dataset.self === "1");
  };
  document.addEventListener("keydown", (e) => {
    if ($("tab-practice").hidden || $("pr-run").hidden || !$("modal").hidden) return;
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.key.toUpperCase();
    if (!queue[pos]) return;
    if (!queue[pos].mcq) { if (e.key === "Enter" && answered === null && document.querySelector("[data-reveal]")) { e.preventDefault(); reveal(); } else if (e.key === "Enter" && answered !== null) { e.preventDefault(); next(); } return; }
    if (LETTERS.includes(k) && answered === null) { e.preventDefault(); answer(k); }
    else if ((e.key === "Enter" || e.key === "ArrowRight") && answered !== null) { e.preventDefault(); next(); }
  });
}

export function resetPractice() {
  const b = state.bank;
  queue = []; session = []; pos = 0; answered = null;
  const cats = G.CATEGORIES.filter((c) => b.items.some((it) => G.categoryOf(it) === c.key));
  $("pr-cat").innerHTML = cats.map((c) => `<option value="${c.key}">${esc(c.label)}</option>`).join("") + (cats.length > 1 ? `<option value="${ANY}">Any paper type</option>` : "");
  const savedCat = store.get("prcat:" + state.subjectId, null);
  $("pr-cat").value = savedCat === ANY && cats.length > 1 || cats.some((c) => c.key === savedCat) ? savedCat : (cats.find((c) => c.key === "MCQ") || cats[0]).key;
  $("pr-none").hidden = true;
  $("pr-setup").hidden = false;
  $("pr-run").hidden = true;
  $("pr-done").hidden = true;
  const saved = store.get("prfilters:" + state.subjectId, null);
  const used = new Set(b.items.flatMap((it) => it.t));
  const chip = (t) => `<label class="chipbox" title="${esc(t.name)}"><input type="checkbox" data-prt="${t.code}" ${saved && saved.topics && !saved.topics.includes(t.code) ? "" : "checked"}> ${t.code} <span class="pr-tname">${esc(t.name)}</span></label>`;
  const groups = topicGroups(b);
  const keep = (t) => t.code !== "OUT" && used.has(t.code);
  $("pr-topics").innerHTML = groups
    ? groups.filter((g) => g.topics.some(keep)).map((g) => `<div class="mgroup"><label class="chipbox grp" title="Every subtopic of ${esc(g.name)}"><input type="checkbox" data-prg="${g.key}"> ${esc(g.key)} ${esc(g.name)}</label>${g.topics.filter(keep).map(chip).join("")}</div>`).join("")
    : b.topics.filter(keep).map(chip).join("");
  const years = b.items.map((i) => i.y);
  $("pr-yfrom").value = saved?.yfrom ?? Math.max(Math.min(...years), b.defaultYearFrom || 0);
  $("pr-yto").value = saved?.yto ?? Math.max(...years);
  $("pr-only").checked = saved?.only ?? true;
  $("pr-old").checked = saved?.old ?? true;
  $("pr-which").value = saved?.which || "new";
  $("pr-order").value = saved?.order || "mixed";
  $("pr-n").value = saved?.n || "0";
  $("pr-demand").value = saved?.demand || "0";
  syncGroupBoxes($("pr-topics"), "data-prg", "data-prt");
}

export function refreshPractice() {
  if (!state.bank) return;
  showCount();
  if (!$("pr-run").hidden && queue[pos] && !$("pr-q").querySelector("canvas")) draw(); // papers arrived after the question was shown
}

function saveFilters() {
  store.set("prfilters:" + state.subjectId, {
    topics: [...document.querySelectorAll("[data-prt]")].filter((c) => c.checked).map((c) => c.dataset.prt),
    only: $("pr-only").checked, old: $("pr-old").checked, which: $("pr-which").value, order: $("pr-order").value, n: $("pr-n").value, demand: $("pr-demand").value,
    yfrom: $("pr-yfrom").value, yto: $("pr-yto").value,
  });
}
function selectedTopics() {
  const t = {};
  document.querySelectorAll("[data-prt]").forEach((c) => (t[c.dataset.prt] = c.checked ? 1 : 0));
  return t;
}
function matches() {
  const b = state.bank, topics = selectedTopics(), rec = progress();
  const yf = +$("pr-yfrom").value || 0, yt = +$("pr-yto").value || 9999;
  const old = $("pr-old").checked, which = $("pr-which").value;
  const share = $("pr-only").checked ? G.ONLY_SELECTED : 0.01;
  const want = +$("pr-demand").value;
  return mcqItems().filter((it) =>
    it.y >= yf && it.y <= yt &&
    (old || !b.guideFirstExam || it.y >= b.guideFirstExam) &&
    (!state.files.size || state.files.has(it.qf)) &&
    answerable(it) &&
    (!want || G.demand(b, it).level === want) &&
    (which === "all" || (which === "wrong" ? rec[it.id]?.ok === 0 : rec[it.id]?.ok !== 1)) &&
    G.topicMatch(it, topics, share));
}
function showCount() {
  const all = matches().length, rec = progress(), cap = +$("pr-n").value;
  const n = cap ? Math.min(cap, all) : all;
  $("pr-how").textContent = cat() === "MCQ"
    ? "Click A, B, C or D and you are told straight away whether you were right."
    : cat() === ANY ? "Multiple choice is marked when you click; for written questions you read the mark scheme and say whether you got it."
    : "Answer on paper, press Show mark scheme, then say whether you got it.";
  const ids = new Set(mcqItems().map((it) => it.id));
  const done = Object.entries(rec).filter(([id]) => ids.has(id));
  const right = done.filter(([, v]) => v.ok === 1).length;
  $("pr-count").textContent = all ? `${all} question${all === 1 ? "" : "s"} match${all === 1 ? "es" : ""}${n < all ? `; you get ${n} of them` : ""}.` : "No questions match. Tick more topics, widen the years or change what to show.";
  // the review queue
  const now = Date.now(), due = dueItems().length, later = P.nextDue(rec, now);
  $("pr-due").hidden = !due;
  $("pr-due-text").textContent = `${due} question${due === 1 ? " is" : "s are"} due for review today. You got ${due === 1 ? "it" : "them"} wrong before.`;
  // questions that can't be marked
  const left = mcqItems().filter((it) => it.m > 0 && !answerable(it));
  $("pr-left").hidden = !left.length;
  $("pr-left").querySelector("summary").textContent = `${left.length} question${left.length === 1 ? "" : "s"} of this paper type ${left.length === 1 ? "is" : "are"} left out of Practise`;
  $("pr-left-list").innerHTML = left.map((it) => `<li>${esc(G.sourceLabel(it, { id: it.id, parts: null }))}</li>`).join("");
  $("pr-start").disabled = !n || !state.files.size;
  $("pr-record").textContent = !state.files.size
    ? "Load the past papers above to see the questions."
    : (done.length ? `So far in ${state.bank.subject}: ${done.length} answered, ${right} right at the last try.` : "") +
      (!due && later ? ` Nothing is due for review today; the next question comes back ${inDays(later, now)}.` : "");
}
function show(which) {
  $("pr-setup").hidden = which !== "setup";
  $("pr-run").hidden = which !== "run";
  $("pr-done").hidden = which !== "done";
  if (which === "setup") showCount();
}

function start() { begin(matches(), $("pr-order").value, +$("pr-n").value); }
// The topic a question is dealt under in mixed order: its first ticked topic.
function dealTopic(it) { const on = selectedTopics(); return it.t.find((t) => on[t]) || it.t[0]; }
function begin(list, order, cap) {
  if (!list.length) return;
  const r = G.rng(G.randomSeed());
  queue = order === "mixed" ? P.interleave(list, dealTopic, r, cap) : list.map((x) => [r(), x]).sort((a, c) => a[0] - c[0]).map((x) => x[1]).slice(0, cap || list.length);
  session = []; pos = 0;
  show("run");
  draw();
}
async function draw() {
  const it = queue[pos], my = ++drawing;
  answered = null;
  $("pr-pos").textContent = `Question ${pos + 1} of ${queue.length}`;
  $("pr-src").textContent = G.sourceLabel(it, { id: it.id, parts: null }) + (it.bk ? " | " + G.bookletName(state.bank) : "");
  $("pr-chips").innerHTML = chips(it.t) + demandChip(it);
  const was = progress()[it.id];
  $("pr-rev").hidden = !P.inQueue(was);
  if (P.inQueue(was)) $("pr-rev").textContent = `Review ${was.st + 1} of ${P.REVIEW_DAYS.length}`;
  $("pr-result").textContent = ""; $("pr-result").className = "pr-result";
  $("pr-pos").textContent += it.mcq ? "" : ` [${it.m} mark${it.m === 1 ? "" : "s"}]`;
  $("pr-ms").innerHTML = ""; $("pr-ms").hidden = true;
  $("pr-opts").classList.toggle("written", !it.mcq);
  $("pr-opts").innerHTML = it.mcq
    ? LETTERS.map((l) => `<button class="btn pr-opt" data-opt="${l}" aria-label="Answer ${l}">${l}</button>`).join("")
    : `<button class="btn primary" data-reveal>Show mark scheme</button>`;
  $("pr-keys").textContent = it.mcq ? "Keys: A to D to answer, Enter for the next question." : "Keys: Enter to show the mark scheme, then Enter for the next question.";
  $("pr-next").disabled = true; $("pr-skip").hidden = false;
  $("pr-next").textContent = pos === queue.length - 1 ? "See my results" : "Next question";
  score();
  const box = $("pr-q");
  box.innerHTML = `<p class="hint">Loading the question…</p>`;
  const cvs = [];
  try { for (const reg of questionRegions(it, null)) { const c = await renderRegion(it.qf, reg, 1.6); if (c) cvs.push(c); } }
  catch (err) { if (my === drawing) box.innerHTML = `<p class="hint">Couldn't show this question: ${esc(err.message)}. Press Skip.</p>`; return; }
  if (my !== drawing) return;
  box.innerHTML = cvs.length ? "" : `<p class="hint">This question's paper isn't loaded. Press Skip.</p>`;
  cvs.forEach((c) => box.appendChild(c));
}
function answer(letter) {
  if (answered !== null) return;
  const it = queue[pos], acc = acceptedAnswers(it), ok = acc.includes(letter);
  answered = letter;
  session.push({ id: it.id, pick: letter, ok });
  const e = recordResult(it.id, ok);
  document.querySelectorAll("[data-opt]").forEach((b) => {
    b.disabled = true;
    if (acc.includes(b.dataset.opt)) { b.classList.add("right"); b.insertAdjacentHTML("beforeend", ' <span class="pr-mark">correct answer</span>'); }
    else if (b.dataset.opt === letter) { b.classList.add("wrong"); b.insertAdjacentHTML("beforeend", ' <span class="pr-mark">your answer</span>'); }
  });
  const res = $("pr-result");
  res.className = "pr-result " + (ok ? "ok" : "bad");
  res.textContent = (ok ? `Correct. The answer is ${acc.join(" or ")}.` : `Wrong. You chose ${letter}; the answer is ${acc.join(" or ")}.`) + " " + comesBack(e);
  $("pr-next").disabled = false; $("pr-skip").hidden = true;
  score();
  $("pr-next").focus();
}
// Written questions: show the mark scheme under the question, then the student marks themself.
async function reveal() {
  const it = queue[pos], my = drawing, box = $("pr-ms");
  $("pr-opts").innerHTML = `<span class="hint">Loading the mark scheme…</span>`;
  box.hidden = false;
  box.innerHTML = `<h3>Mark scheme</h3>`;
  try {
    for (const reg of markschemeRegions(it, null)) { const c = await renderRegion(it.mf, reg, 1.6); if (my !== drawing) return; if (c) box.appendChild(c); }
  } catch (err) { box.insertAdjacentHTML("beforeend", `<p class="hint">Couldn't show the mark scheme: ${esc(err.message)}.</p>`); }
  if (my !== drawing) return;
  $("pr-opts").innerHTML = `<button class="btn pr-self" data-self="1">I got it right</button><button class="btn pr-self" data-self="0">I got it wrong</button>`;
  box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
}
function selfMark(ok) {
  if (answered !== null) return;
  const it = queue[pos];
  answered = ok ? "right" : "wrong";
  session.push({ id: it.id, pick: answered, ok });
  const e = recordResult(it.id, ok);
  document.querySelectorAll("[data-self]").forEach((b) => { b.disabled = true; if ((b.dataset.self === "1") === ok) b.classList.add(ok ? "right" : "wrong"); });
  const res = $("pr-result");
  res.className = "pr-result " + (ok ? "ok" : "bad");
  res.textContent = (ok ? "Marked as right." : "Marked as wrong.") + " " + comesBack(e);
  $("pr-next").disabled = false; $("pr-skip").hidden = true;
  score();
  $("pr-next").focus();
}
function score() {
  const right = session.filter((x) => x.ok).length;
  const el = $("pr-score");
  el.textContent = session.length ? `${right} of ${session.length} right` : "No answers yet";
  el.className = "tot";
}
function next() {
  if (pos >= queue.length - 1) return finish();
  pos++;
  draw();
}
function finish() {
  drawing++;
  const right = session.filter((x) => x.ok).length, n = session.length;
  $("pr-done-title").textContent = n ? `You got ${right} of ${n} right${n ? ` (${Math.round((100 * right) / n)}%)` : ""}` : "No questions answered";
  const byTopic = {};
  const idx = G.itemIndex(state.bank);
  for (const s of session) for (const t of idx[s.id].t) { (byTopic[t] ??= [0, 0])[1]++; if (s.ok) byTopic[t][0]++; }
  $("pr-done-text").textContent = n ? "By topic:" : "";
  const wrong = session.filter((x) => !x.ok);
  $("pr-done-list").innerHTML = (n ? `<table class="xtable"><thead><tr><th>Topic</th><th>Right</th></tr></thead><tbody>${Object.entries(byTopic).sort().map(([t, [a, c]]) => `<tr><td><b>${esc(t)}</b> ${esc(topicName(t))}</td><td>${a} of ${c}</td></tr>`).join("")}</tbody></table>` : "") +
    (wrong.length ? `<p><b>Got wrong:</b> ${wrong.map((x) => esc(G.sourceLabel(idx[x.id], { id: x.id, parts: null }))).join("; ")}. They come back for review tomorrow.</p>` : "");
  show("done");
}

// From the Progress page: set Practise up for one topic (questions not yet right) and show it.
export function practiseTopic(code, catKey) {
  document.querySelectorAll("[data-prt]").forEach((c) => (c.checked = c.dataset.prt === code));
  if ([...$("pr-cat").options].some((o) => o.value === catKey)) $("pr-cat").value = catKey;
  $("pr-only").checked = false; $("pr-which").value = "new"; $("pr-demand").value = "0";
  store.set("prcat:" + state.subjectId, cat());
  syncGroupBoxes($("pr-topics"), "data-prg", "data-prt");
  saveFilters();
  show("setup");
}
export function dueCount() { return state.bank ? dueItems().length : 0; }
