# REVERTS.md — the offbook undo shelf

Everything here exists so a change can be taken back in one step, months from now,
without re-reading the diff. Each entry says **what changed**, **how to undo it**, and
**what it cost** so the trade is visible.

Baseline before all of this: commit `a556fe9` (2026-10-08) — also tagged
`offbook-pre-nov2026`. That is the build the 2026-11-28 ZOE conversation ran on.

---

## 1. Model profile (the dial)

**Where:** `index.html` → `const MODEL_PROFILE_DEFAULT='smart';` (search for the
`MODEL PROFILE` banner, just above `PRICES`).

| value | models | what a whole-script read + 4 follow-ups costs |
|---|---|---|
| `'smart'` (current) | `gpt-4o` for anything read as coaching, `gpt-4o-mini` for utility calls (parse, OCR, scene breaks, genre guess, pre-take card) | ≈ **$0.16** |
| `'cheap'` | `gpt-4o-mini` everywhere — the pre-2026-11-27 behaviour and the build that produced the 11-28 ZOE convo | ≈ **$0.01** |

**To revert:** change `'smart'` to `'cheap'`. Nothing else. The next page load applies it
once (guarded by `localStorage offbook_model_profile`), and any toggle you tap afterwards
still wins.

**Short version:** "revert the offbook model" → this row.

**What it does NOT touch:** prompts, the parse cache, the cost meter, saved work.

---

## 2. Prompts + coach pack + prep gate + "Copy my read"

**Undo:** `git revert <commit that touched the prompt text>` — one commit, prompt text
only. The pieces, in case a partial revert is wanted:

- `COACH_PACK` (3.1k chars) prepended to every script-work call by `withPack()` — Doug's
  four hand-checks and her recurring misses. Deleting the `withPack(...)` wrapper around
  `systemPrompt` in `sendWork()` removes it without touching any prompt text.
- `STORY_PROMPT` +2.4k: 26 rules under "HER READ IS THE THING YOU TEST" (check every claim
  against the sides, name contradictions, never ratify a detail that isn't there).
- `CRAFT_PROMPT` +2.0k, `COACH_PROMPT` +1.7k, `GUTCHECK_PROMPT` +0.4k.
- The nine-card prep gate (`PREP_FIELDS`/`ADMIN_ITEMS`) and `prepDigest()`/"Copy my read" —
  the handoff message she sends her coach.

**2026-11-29 — the GENRE CONTRACT** (prompt text only; `sw.js` offbook-v66):

- `CRAFT_PROMPT` +1.4k: a fourth opener line, "THEN NAME THE GENRE CONTRACT" — every scene in the
  genre has to [behaviour] / never [what it can't hold], plus one comp to study; covers the scenes
  where nothing genre-specific happens; forbids softening the named genre. Also a fourth
  "nine actors" check (THE GENRE-BLIND READ) and framing/proximity as a production swing.
- `STORY_PROMPT` +0.25k: GIVEN CIRCUMSTANCES now carries the genre contract + one comp.
- `COACH_PACK` +0.7k: "THE GENRE IS A RULE, NOT A SETTING" and "GO WATCH THE COMPARABLES."
- *To undo:* delete those three additions; the pins named "genre contract" in `test-scenes.mjs`
  fail loudly if you remove the text without removing them.
- *Cost:* ~$0.003/call on gpt-4o at current sizes (pack ~1.05k tokens, CRAFT ~6.0k).
- *Why:* Doug's HATCH/ZOE note (2026-11-29) — body horror makes every scene improperly intimate.
  The breakdown was character-true and genre-silent because genre was only ever a label.

**Risk of undoing:** the reads go back to the softer, unverified style she complained about
on 2026-11-27.

---

## 3. Tier 1 cost work (kept regardless of the model dial)

All of this is output-neutral: it cannot change a single word of a read.

- **Parse cache** — IndexedDB store `parses` (DB v5). `file:<sha256>` = a whole PDF read;
  `pt:<hash>` / `po:<hash>` = one page's text or rendered image. Re-uploading identical
  bytes makes **zero** API calls; a revision pays only for changed pages. Capped at
  `PARSE_CACHE_MAX` (400 entries) via `localStorage offbook_parse_cache_keys`.
  *To disable:* make `parseCacheGet()` return `null` and `parseCacheSet()` a no-op.
- **Cost meter** — `PRICES`, `costOfCall()`, `usageCost()`, `recordUsage()`, `renderCostLine()`.
  Per-script totals live on the saved script (`script.cost`), all-time in
  `localStorage offbook_cost_total`. *To reset the counter:* delete that key; per-script
  numbers live in the script record.
- **A named script's upload/parse/OCR bill goes to that script** via `_costGoesToPending`
  + `foldPreSaveCost()` — `curName` still points at the previously open script while
  `doPDF` runs, so without it the bill landed on the wrong script.
- **OCR quote** — `ocrEstimateCents()` ≈ 0.055¢/page on 4o-mini vision (an 8-page scan is
  about 0.44¢; the old copy said "about 8¢").
- **↻ Reset scene work** — clears every scene's breakdown, coach chat and the Story
  Analysis, keeping the lines, the parse cache and her own typing
  (`pretake`/`checklist`/`draft`).

---

## 3b. Project context (the HATCH/RUONAN gap)

**Where:** `index.html` → `projectDigest()` (search for `PROJECT CONTEXT` above it),
`projectContextBlock()`, `projectContextInfo()`, `refreshProjectContext()` + the
`📁 Project context` button in `#wk-secondary`, and `wkViewState().refreshProj`.

**What changed (2026-11-30):** a side linked to a project gets the project's OTHER sides
in its prompts. That existed, but was useless in practice:

| | before | now |
|---|---|---|
| content | dialogue only | dialogue **+ action/direction** (`before`/`after`) |
| per-side cap | 2,500 chars | **12,000** (a 9-page side arrives whole) |
| project-wide cap | none | **24,000** chars, truncated side says so |
| truncation | silent `…` | `…[CUT — only the first N characters …]` |
| a side added later | only a rebuilt thread saw it | **📁 Project context** folds it into the existing thread |

The button appends ONE hidden user turn (`{internal:true}`, skipped by `renderThread()`)
carrying the same `<project>` block plus a re-read instruction, so the existing breakdown,
coach chat and history stay — only the reply is new. Pinned in `test-scenes.mjs`
("projectDigest: action/direction rides along", "arrives WHOLE", "says how much was
dropped", "project-wide cap", "↻ Project context is offered only…").

**To revert:** `git revert <this commit>`. The 2,500-char dialogue-only digest and the
absence of the button come back; nothing else in the app depends on either.

**Cost:** the digest rides only in a thread's FIRST message. A 9-page side ~2.4k tokens ≈
**+0.4¢ per new thread** on gpt-4o (cached prefix halves it after turn 1). The button is
one extra turn on a thread that already exists (~1–2¢), not a rebuild.

---

## 3c. Two-column (bilingual) sides — the column question

**Where:** `index.html` → the `BILINGUAL (TWO-COLUMN) SIDES` banner above
`extractPDFPages()`: `COL_GAP_MIN`, `COL_MIN_ROWS`, `CJK_CHAR`, `isSidesFurniture()`,
`rowColumnGap()`, `pageColumnBand()`, `rowSide()`, `isCueRowText()`, `pageCjkSide()`,
`renderPageText()`, `columnStats()`; `askColumns()` beside `askOCR()`; and the column
branch in `doPDF()`.

**What changed (2026-12-04):** casting sides for a bilingual shoot (HATCH/RUONAN — Chinese
left, English right, a cue above each, plus red `START SC.2` / `END SC.2` markers) used to
parse as garbage. `extractPDFPages` joined each row left-to-right, so a row became
`为什么门锁了？打开，我要上厕所。        Open the door. Why is it`, and the parser glued the
two languages into one line, doubled every cue and read the wrapped continuation rows as
stage action. OCR did not help — the page has a real text layer, so vision re-read the same
two columns as an image.

| | before | now |
|---|---|---|
| a bilingual page | both languages in one line | split at the gutter, only the column she reads is kept |
| which column | n/a | **asked once per upload** (`Chinese — left column` / `English — right column` / `Both`) |
| direction markers, `RUONAN 3/8`, `57.`, `(MORE)` | fed to the parser | dropped by `isSidesFurniture()` |
| vertical watermark | read as a row | dropped (rotated transform) |
| file-level parse cache | key `file:<sha>` | `file:<sha>` or `file:<sha>:<column>`, records `v:2` |

**How the split works** (it took four wrong versions; don't "simplify" it back):

- **pdf.js hands us one item per GLYPH on these sides**, so gaps between items mean nothing.
  Row extents do: the gutter is computed from ROW edges, not item edges.
- With ideographs on the page, the gutter is **exact**: `pageColumnBand()` puts it between the
  CJK column's right edge and the first Latin body row to its right (mirrored when the CJK is
  the right-hand column), requiring ≥3 such rows and `≥ COL_GAP_MIN` of space.
- Rows crossing the gutter are `shared` and always kept — full-width action, and a line of
  dialogue with no translation twin (RUONAN's centred lines on this page), which also keeps
  its cue via the "cue follows its dialogue" rule.
- A row strictly LEFT of the gutter that is plain Latin is a flush-left action line
  (`unlock the door.`), **not** the other column — so the content check only drops CJK rows on
  the CJK side. Classifying purely by x drops her action; classifying purely by language keeps
  the translation.
- A Latin/Latin bilingual (English/French) has no content signal: the doubled cue row marks
  the gutter, best effort by design.
- **`isSidesFurniture` must never run per item**: `40.` arrives as `4`,`0`,`.` and `.` is every
  full stop in the script — one version ate all of them. Page-number matching is row-level only
  (`isSidesFurniture(s,true)`).

`v:2` on the cache record means a pre-change entry is **ignored** rather than reused on a
bilingual file (unchanged pages still hit the per-page `pt:`/`po:` cache, so re-checking is
free). Pinned in `test-scenes.mjs` — `isSidesFurniture`, `rowColumnGap`, `pageColumnBand`,
`pageCjkSide`, `renderPageText`, `columnStats`, 20 assertions incl. the false-positive cases
(an ordinary one-column script must never trigger the question).

**Verified live** (headless Chrome + CDP, no API spend): the `right` read of the original
HATCH/RUONAN PDF is word-for-word identical to the hand-rebuilt clean script; the `left` read
keeps the Chinese and her English lines that have no twin; `2026-11-27 ZOE sides.pdf` gets the
question on its one bilingual page only; a plain script gets none.

**To revert:** `git revert <this commit>`. Both columns come back glued together and the
column question disappears; nothing else in the app depends on any of it. Scripts she already
saved keep their lines — a revert only changes what the NEXT upload does.

**Cost:** zero extra API calls. The question is asked before any page is charged, and the
split only reduces the text sent to the parser.

---

## 4. How to check a revert actually took

```bash
cd ~/Projects/offbook
node test-scenes.mjs   # expect 333+ passed, 0 failed
node test-scorer.mjs   # expect 55 passed, 0 failed
```

Then, in the app: open any script → Scene work. The cost line under the route badge should
read just what that script has spent, and the 💸 Cheap mode box should match the dial.

Live check after a push (GitHub Pages rebuilds in ~1 minute):

```bash
curl -s https://nicolelaww.github.io/offbook/ | grep -c "Copy my read"     # 1 = new build
curl -s https://nicolelaww.github.io/offbook/ | grep -o "MODEL_PROFILE_DEFAULT='[a-z]*'"
```

---

## 5. Rebuilding a specific state

| want | command |
|---|---|
| exactly what ran on 2026-11-28 (old prompts, mini, no cache) | `git checkout offbook-pre-nov2026 -- index.html sw.js && git push` |
| new prompts, cheap models | set the dial to `'cheap'`, push |
| new prompts, smart models, no metering | `git revert <tier1 commit>` |
