# IB Past Paper Generator

Builds a practice paper out of **real IB past-paper questions**. Pick the topics, the paper types and the marks, review the paper, then download two PDFs: the question paper and its mark scheme.

Nothing is generated or rewritten: every question, diagram and mark-scheme entry is cropped straight from the original past papers.

## Using it

**Pick the subject** (Physics HL, Chemistry HL, Math AA HL or Economics SL). If the site was set up with built-in papers (see *Built-in papers* below), that is all: the papers are already there and nothing needs uploading. Otherwise **load your past papers** (top of the page): click *Choose past-paper folder* and pick that subject's folder of IB past papers (one subfolder per exam session). Files are matched by size and SHA-256 fingerprint, so renamed or reorganised folders still work. Your PDFs never leave your computer.

The page has four tabs:

### Generate
- **Topics**: the list changes with the subject: Physics subtopics A.1 … E.5 plus *TOOLS*, Chemistry S1.1 … R3.4, Math AA's 83 subtopics (SL 1.1 … AHL 5.19) grouped under its 5 topics, each with a tick-all and a *Weight all* control. Each is weighted *A bit*, *Normal* or *A lot*.
- **Marks by paper type**: also per subject. Physics and Chemistry: multiple choice (Paper 1 / 1A, 1 mark each), Paper 1B, Paper 2 and Paper 3. Math AA: Papers 1, 2 and 3. Any of them can be 0. Typing a **total** adjusts the type ticked *fill the rest*.
- **Options**: year range, older-syllabus questions on or off, how strictly a question must match your topics, whether the question paper shows sources, and whether to skip questions from excluded papers.
- **Generate**: whole questions are picked at random across years, then stand-alone parts top up the last few marks, so each total is exact when enough questions exist.
- **Review rounds**: **Remove**, **Replace** (same marks), untick parts to keep only some of a question, reorder, or **View with mark scheme**. Then **Fill the gaps** brings each paper type back to its marks with new questions. Removed questions never come back.

### Pick manually
A split view. On the left, filter by topics, paper type, years, marks and syllabus, and tick questions to add them. On the right is your paper: reorder, remove, keep only some parts, view, and download. It's the same paper as the Generate tab, so you can generate first and fine-tune by hand. Questions from excluded papers are marked *used before*.

### Practise
One question at a time. Pick the paper type. For written papers (Paper 1, 2, 3, including all of Math AA) you answer on paper, press **Show mark scheme** and say whether you got it right. For multiple choice, tick the topics, press **Start practising**, then click **A**, **B**, **C** or **D** (or press the key): the page says straight away whether you were right and shows the correct answer from the answer key. It keeps a running score, ends with a per-topic breakdown, and remembers in your browser which questions you got right, so you can practise only new ones or only the ones you got wrong. **Only my topics** (on by default) skips any question that also needs a topic you didn't tick. 

**Due for review.** A question you get wrong comes back after 1 day. Get it right then and it returns after 3 days, then 7; right a third time and it leaves the queue. A wrong answer at any point starts it again at 1 day. When questions are due, Practise shows **Review them now**. **Order: Mixed** deals one question from each ticked topic in turn, and **How many** sets the length of a session. Questions that can't be marked (the IB withdrew them, or their mark scheme isn't in the papers) are left out and listed under the Start button.

### Mock exam
A whole real past paper, or a random paper of the marks you choose, against a countdown. Nothing is marked until you press **Finish and mark** or the time runs out; a reload keeps the paper and the clock. Multiple choice is marked from the answer key. For written questions you see the mark scheme and type the marks you earned; a whole question with under half marks joins the review queue.

Mock timing comes from the papers themselves: a real paper gets the time printed on its cover (Papers 1A and 1B share one sitting, so each gets its share), and a random paper gets the minutes per mark of recent papers of that type. Where a paper lets candidates choose questions, every question is shown, the printed time is kept and only the questions you mark are counted. `tools/add_durations.py <subject-id>` reads the covers and stores only the minutes and the choice flag in `data/<subject-id>.json`.

### Demand (an estimate)
Practise can filter by **Demand**: lower, medium or higher. This is the site's own estimate, not an IB rating; the IB publishes no difficulty figure per question. A question gets a point for combining two or more syllabus topics (two points for four or more, or three or more in multiple choice), a point if it is a written question whose marks are in the top third for its paper type, and a point for higher-level-only content. No points is lower, one is medium, two or more is higher. The label on each question says why in its tooltip.

### Progress
Every topic with the share you got right at your last try, weakest first, and a **Practise** button for each. **Save progress to a file** and **Load a progress file** back it up or move it to another device; loading adds to what is already there and keeps the later try of each question.

### Remembered papers
With **Remember these papers in this browser** ticked (the default), the papers you choose are copied into the browser's own storage on your device, so the next visit opens straight into the questions with no folder to pick. **Forget saved papers** removes the copies. Nothing is uploaded.

### Only my topics
The same strict match is in Generate (a tick box under the topics) and in Pick manually (*Topic match*). A question tagged A, B and C is not used when only A is ticked; a question tagged only A is.

### Exclusions
Paste the **paper codes** of papers you've already used, as many as you like. Their questions are then skipped by the generator. Every generated PDF prints its paper code at the top, and *Copy paper code* gives it too. Codes copied from a PDF with line breaks still work. Exclusions are saved in your browser.

### How it works
A plain-language explanation of the random picker.

### Paper codes vs seeds
A **seed** drives the randomness: the same settings and seed give the same first-round paper. A **paper code** records the exact final questions and kept parts, so it's what you use to rebuild a paper (*Load a paper code*) or exclude it.

## Built-in papers

`python3 tools/link_papers.py <subject-id> <folder>` matches a folder of past papers to the bank (by size and SHA-256), links it in as `papers/<subject-id>/` and writes `papers/<subject-id>.json`. When the page finds that file, it loads the papers itself and hides the folder picker. `papers/` is in `.gitignore`: the papers are IB copyright, so keep them out of this public repository and only serve them where you are allowed to (your own computer, or a private site for your own use).

## Copyright

IB past papers and mark schemes are copyright of the International Baccalaureate Organization. **This repository contains none of them** (the optional `papers/` folder is never committed). `data/*.json` holds only metadata: year, session, paper, question number, marks, syllabus topics, the data-booklet flag, multiple-choice answer letters, and the page positions of each question and mark-scheme entry. Each user supplies their own copies of the papers.

## How it works

- `data/subjects.json` lists the subjects in the dropdown. Each points to a question bank (`data/physics-hl.json`, `data/chemistry-hl.json`, `data/math-aa-hl.json`). A bank can list its own paper types (`categories`), booklet name (`booklet`) and topic groups (`groups`, keyed by the code before the dot); without them it gets the Physics paper types. Don't reorder an existing subject's paper types: paper codes depend on that order.
- Each bank holds every question Each question has its topics per part, which parts depend on which (`needs`), the marks, and where it sits in the original PDF (page and rectangle in PDF coordinates).
- `js/generator.js`: seeded random selection, exact mark totals (whole questions plus a small subset-sum over stand-alone parts), replace, partial questions, fill-the-gaps rounds and paper codes. Pure JavaScript with no page code, so it also runs in Node.
- `js/pdfbuild.js` crops the regions out of the original PDFs as vector graphics with [pdf-lib](https://github.com/Hopding/pdf-lib).
- `js/progress.js` is the study logic (review queue, mixed order, topic totals, progress file), also pure functions; `js/papers-store.js` keeps remembered papers in IndexedDB.
- `js/app.js`, `js/core.js` and `js/tab-*.js` are the page (tabs, folder loading, previews with [pdf.js](https://github.com/mozilla/pdf.js), the shared paper panel).
- `tools/export_bank.py` builds a bank from an `ibsort` run (`--categories` and `--booklet` set the paper types and booklet name). That's the pipeline that split the papers into questions and classified each part against the subject guide.

Run locally with any static server, e.g. `python3 -m http.server` in this folder, then open http://localhost:8000. Opening `index.html` directly from disk won't work, because browsers block module scripts from `file://`.

## Current banks

Files are matched by size and SHA-256, so load the subject's folder as downloaded (Physics_HL, Chemistry_HL, Math_HL, Economics_SL).

**Physics HL**: 219 papers (1999–2025), 5,045 questions, classified against the Physics guide for first assessment 2025.
- Paper 1B only exists from 2025, so there are few 1B questions.
- 1999 papers are scans: some question boundaries and marks are unreliable, so the year range starts at 2000 by default.
- Mark schemes for a small number of questions (mostly 1999–2001 options) could not be located; their mark-scheme entry says so.

**Chemistry HL**: 201 papers (2000–2025), 4,821 questions, classified against the Chemistry guide for first assessment 2025.
- Paper 3 (options) is from the older syllabus, last set in 2024. The 2025 syllabus has Papers 1A, 1B and 2.

**Math AA HL**: 271 papers (2000–2025), 2,484 questions, classified against the 83 subtopics of the Math: analysis and approaches guide (first assessment 2021). Each part is tagged with the subtopics it examines, not every skill it uses along the way. The subtopic names are short descriptions of the guide's content statements (the guide gives codes only).
- Before 2021 this was Mathematics HL; its Paper 3 option papers (statistics, sets, series, discrete) count as Paper 3.
- Questions needing the formula booklet are flagged, and the PDF says "Formula booklet required".

**Economics SL**: 123 papers (2000–2025), 844 questions, classified against the 28 SL subtopics of the Economics guide (first assessment 2022). Paper 1 essay parts (a) and (b) are tagged separately, each with the subtopics it examines. Content that is HL only in the current guide (asymmetric information, market power, equity) counts as not in the current syllabus.
- Paper 1 was multiple choice from 2000 to 2004 (its own paper type, off by default) and extended response from 2005.
- 2024–2025 Paper 2 is the shared HL/SL paper.
- Five questions whose text was removed for copyright in the published papers are left out.

## Licences

Code: MIT. Bundled libraries: pdf-lib (MIT) and pdf.js (Apache-2.0). Their licence files are in `vendor/`.
