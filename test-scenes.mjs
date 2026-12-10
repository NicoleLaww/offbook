// Regression tests for scene-boundary and save/carryover logic in index.html:
// recomputeScenes() (the derive-scenes-from-sceneStart-flags engine
// everything else sits on), sceneFingerprint()/bestFuzzySceneMatch() (exact
// and fuzzy matching deciding whether a re-uploaded revision's scene carries
// its Scene Work forward — a wrong match silently misattaches one scene's
// breakdown to a different scene, worse than losing it outright),
// findMergeCandidate() (the merge-reversion suggestion), computeSavedUpdate()
// (the exact spot a bare object rebuild once silently dropped a script's
// genre tag on every save), and cleanChar() (character-name cleanup).
//
// No test framework, no build step — same shape as test-scorer.mjs, and for
// the same reason: it extracts the ACTUAL current implementation straight out
// of index.html, so this can never silently drift from the real code.
//   node test-scenes.mjs
//
// NOT covered here (same boundary test-scorer.mjs draws): anything that
// touches the DOM or IndexedDB directly (buildScript, saveCurrent,
// toggleSceneStart/undoMerge's own wrapper, loadScript). Those are exercised
// live (local server + Claude Browser tool) each time they change, per this
// project's standing convention — this file is for the pure logic underneath
// them, cheap enough to run on every commit.

import { readFileSync } from 'fs';

const src = readFileSync(new URL('./index.html', import.meta.url), 'utf8');

// Extracts one top-level `function name(...){...}` body verbatim out of the
// real source. This codebase's functions are consistently unindented at the
// top level, so a real closing brace is either on the SAME line as the
// opening one (a one-liner) or alone at column 0 on its own line — neither
// pattern is fooled by an indented inner `});` or (norm's case) a literal
// `{`/`}` sitting inside a regex character class, both of which have
// something else on their line besides the brace.
function extractFn(name) {
  const startMarker = `function ${name}(`;
  const start = src.indexOf(startMarker);
  if (start === -1) throw new Error(`Could not find function ${name}() in index.html — renamed or moved?`);
  const openBrace = src.indexOf('{', start);
  const nextNewline = src.indexOf('\n', openBrace);
  const sameLineClose = src.indexOf('}', openBrace);
  let end;
  if (sameLineClose !== -1 && (nextNewline === -1 || sameLineClose < nextNewline)) {
    end = sameLineClose + 1; // one-liner
  } else {
    const closeAtCol0 = src.indexOf('\n}', openBrace);
    if (closeAtCol0 === -1) throw new Error(`Could not find the end of ${name}() — did its formatting change?`);
    end = closeAtCol0 + 2; // include the "\n}"
  }
  return src.slice(start, end);
}
// Same idea as extractFn but for a single-statement `const NAME=...;` — used
// for FREE_RETRY_BACKOFF, which nextRetryDecision() closes over.
function extractConst(name) {
  const startMarker = `const ${name}=`;
  const start = src.indexOf(startMarker);
  if (start === -1) throw new Error(`Could not find const ${name} in index.html — renamed or moved?`);
  const end = src.indexOf(';', start) + 1;
  return src.slice(start, end);
}

// Same idea as extractConst, for a multi-line `...` template-literal prompt.
// Asserts it has no ${...} interpolation so the raw text IS the final prompt.
function extractPrompt(name) {
  const marker = `const ${name}=\``;
  const start = src.indexOf(marker);
  if (start === -1) throw new Error(`Could not find prompt ${name} in index.html — renamed or moved?`);
  const bodyStart = start + marker.length;
  const end = src.indexOf('`;', bodyStart);
  const body = src.slice(bodyStart, end);
  if (body.includes('${')) throw new Error(`${name} has template interpolation — test would not see the real prompt`);
  return body;
}
const COACH_PROMPT = extractPrompt('COACH_PROMPT');
const PRETAKE_PROMPT = extractPrompt('PRETAKE_PROMPT');
const CRAFT_PROMPT = extractPrompt('CRAFT_PROMPT');
const SCENEBREAK_PROMPT = extractPrompt('SCENEBREAK_PROMPT');
const BREAKDOWN_READ_PROMPT = extractPrompt('BREAKDOWN_READ_PROMPT');
const STORY_PROMPT = extractPrompt('STORY_PROMPT');
const COACH_PACK = extractPrompt('COACH_PACK');
const GUTCHECK_PROMPT = extractPrompt('GUTCHECK_PROMPT');

const scope = new Function(`
  ${extractFn('norm')}
  ${extractFn('deElongate')}
  ${extractConst('CONTRACTIONS')}
  ${extractFn('aliasForms')}
  ${extractFn('cleanChar')}
  ${extractFn('sceneFingerprint')}
  ${extractFn('findMergeCandidate')}
  ${extractFn('computeSavedUpdate')}
  ${extractFn('tokenize')}
  ${extractFn('lev')}
  ${extractFn('wordsClose')}
  ${extractFn('weq')}
  ${extractFn('lcs')}
  ${extractFn('bridgeBoundaries')}
  ${extractFn('bestMatches')}
  ${extractFn('sceneTokens')}
  ${extractFn('bestFuzzySceneMatch')}
  ${extractFn('carryLineFlags')}
  ${extractFn('isOverloadMsg')}
  ${extractFn('isQuotaMsg')}
  ${extractConst('FREE_RETRY_BACKOFF')}
  ${extractFn('nextRetryDecision')}
  let SL;
  ${extractFn('recomputeScenes')}
  let _scriptsCache;
  ${extractFn('loadSaved')}
  ${extractFn('checklistCount')}
  ${extractFn('genreCounts')}
  ${extractFn('pickCarriedGenre')}
  ${extractFn('cleanGemErr')}
  ${extractFn('parsePretakeReply')}
  ${extractFn('threadAfterBreakdownReset')}
  ${extractFn('wkViewState')}
  ${extractFn('looksLikeUnsplitScenes')}
  ${extractConst('COACH_ASK_SUFFIX')}
  ${extractConst('COACH_ASK_SUFFIX_OLD')}
  ${extractConst('COACH_TAKE_NUDGE')}
  ${extractFn('hasScriptQuote')}
  ${extractConst('QUOTE_GATE_RETRY')}
  ${extractConst('PREP_FIELDS')}
  ${extractConst('ADMIN_ITEMS')}
  ${extractFn('prepGaps')}
  ${extractFn('adminGaps')}
  ${extractFn('prepDigest')}
  ${extractFn('parseSceneBreaks')}
  ${extractFn('parseCoachQuestions')}
  ${extractFn('buildCoachAnswerMessage')}
  ${extractFn('charKey')}
  ${extractFn('roleOptions')}
  ${extractFn('sideLabelFromFilename')}
  ${extractFn('commonNamePrefix')}
  ${extractFn('projectCharacters')}
  ${extractFn('projectGenre')}
  ${extractFn('projectNames')}
  ${extractFn('playingChars')}
  ${extractFn('projectDigest')}
  ${extractFn('pickCarriedProject')}
  ${extractFn('hashStr')}
  ${extractConst('PRICES')}
  ${extractFn('priceFor')}
  ${extractFn('costOfCall')}
  ${extractFn('usageCost')}
  ${extractFn('fmtUsd')}
  ${extractFn('ocrEstimateCents')}
  ${extractFn('workAfterSceneWorkReset')}
  ${extractFn('costAdd')}
  ${extractConst('MODEL_PROFILE_DEFAULT')}
  ${extractFn('cheapFlagForProfile')}
  ${extractFn('joinRowItems')}
  ${extractConst('COL_GAP_MIN')}
  ${extractConst('COL_MIN_ROWS')}
  ${extractConst('CJK_CHAR')}
  ${extractFn('isSidesFurniture')}
  ${extractFn('rowColumnGap')}
  ${extractFn('pageColumnBand')}
  ${extractFn('rowSide')}
  ${extractFn('isCueRowText')}
  ${extractFn('pageCjkSide')}
  ${extractFn('renderPageText')}
  ${extractFn('columnStats')}
  ${extractFn('cleanPageText')}
  ${extractFn('isSlugline')}
  ${extractFn('sceneNumFromHeading')}
  ${extractFn('stripSceneNum')}
  ${extractFn('scriptSceneFor')}
  ${extractFn('normHeading')}
  ${extractFn('filterHeadings')}
  ${extractFn('extractCompassOffer')}
  ${extractFn('getScriptRoute')}
  let curName='';
  let _sessionWork={};
  ${extractFn('workKey')}
  ${extractFn('getWork')}
  let _sceneFilter='all';
  ${extractFn('currentSceneLines')}
  ${extractFn('groupBlocks')}
  ${extractFn('blockText')}
  ${extractFn('sceneText')}
  let _logView='date';
  ${extractFn('logGroupKey')}
  let _wkTab='breakdown';
  function writeSaved(arr){_scriptsCache=arr;} // storage stub — the real one persists to IndexedDB; the logic under test is setWork/wkChat/saveChat
  ${extractFn('setWork')}
  ${extractFn('wkChat')}
  ${extractFn('saveChat')}
  return { COACH_ASK_SUFFIX, COACH_ASK_SUFFIX_OLD, COACH_TAKE_NUDGE, hasScriptQuote, QUOTE_GATE_RETRY, PREP_FIELDS, ADMIN_ITEMS, prepGaps, adminGaps, prepDigest, norm, cleanChar, sceneFingerprint, findMergeCandidate, computeSavedUpdate, sceneTokens, bestFuzzySceneMatch, carryLineFlags, isOverloadMsg, isQuotaMsg, nextRetryDecision, FREE_RETRY_BACKOFF, recomputeScenes, setSL: v => SL = v, getSL: () => SL, checklistCount, genreCounts, pickCarriedGenre, cleanGemErr, parsePretakeReply, threadAfterBreakdownReset, wkViewState, looksLikeUnsplitScenes, parseSceneBreaks, parseCoachQuestions, buildCoachAnswerMessage, charKey, roleOptions, sideLabelFromFilename, commonNamePrefix, projectCharacters, projectGenre, projectNames, playingChars, projectDigest, pickCarriedProject, joinRowItems, isSidesFurniture, rowColumnGap, pageColumnBand, rowSide, isCueRowText, pageCjkSide, renderPageText, columnStats, cleanPageText, isSlugline, filterHeadings, sceneNumFromHeading, stripSceneNum, scriptSceneFor, extractCompassOffer, wkChat, saveChat, setWork, getScriptRoute, getWork, currentSceneLines, groupBlocks, blockText, sceneText, logGroupKey, setScriptsCache: v => _scriptsCache = v, setCurName: v => curName = v, setWkTab: v => _wkTab = v, getScriptsCache: () => _scriptsCache, setSessionWork: v => _sessionWork = v, setSceneFilter: v => _sceneFilter = v, setLogView: v => _logView = v, hashStr, priceFor, costOfCall, usageCost, fmtUsd, ocrEstimateCents, workAfterSceneWorkReset, costAdd, MODEL_PROFILE_DEFAULT, cheapFlagForProfile };
`)();
const { COACH_ASK_SUFFIX, COACH_ASK_SUFFIX_OLD, COACH_TAKE_NUDGE, hasScriptQuote, QUOTE_GATE_RETRY, PREP_FIELDS, ADMIN_ITEMS, prepGaps, adminGaps, prepDigest, cleanChar, sceneFingerprint, findMergeCandidate, computeSavedUpdate, sceneTokens, bestFuzzySceneMatch, carryLineFlags, isOverloadMsg, isQuotaMsg, nextRetryDecision, FREE_RETRY_BACKOFF, setSL, getSL, recomputeScenes, checklistCount, genreCounts, pickCarriedGenre, cleanGemErr, parsePretakeReply, threadAfterBreakdownReset, wkViewState, looksLikeUnsplitScenes, parseSceneBreaks, parseCoachQuestions, buildCoachAnswerMessage, charKey, roleOptions, sideLabelFromFilename, commonNamePrefix, projectCharacters, projectGenre, projectNames, playingChars, projectDigest, pickCarriedProject, joinRowItems, isSidesFurniture, rowColumnGap, pageColumnBand, rowSide, isCueRowText, pageCjkSide, renderPageText, columnStats, cleanPageText, isSlugline, filterHeadings, sceneNumFromHeading, stripSceneNum, scriptSceneFor, extractCompassOffer, wkChat, saveChat, setWork, getScriptRoute, getWork, currentSceneLines, groupBlocks, blockText, sceneText, logGroupKey, setScriptsCache, setCurName, setWkTab, getScriptsCache, setSessionWork, setSceneFilter, setLogView, hashStr, priceFor, costOfCall, usageCost, fmtUsd, ocrEstimateCents, workAfterSceneWorkReset, costAdd, MODEL_PROFILE_DEFAULT, cheapFlagForProfile } = scope;

let pass = 0, fail = 0;
function t(desc, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; }
  else { fail++; console.error(`✗ ${desc}\n    expected: ${JSON.stringify(expected)}\n    got:      ${JSON.stringify(actual)}`); }
}

// --- cleanChar(): character-cue cleanup ---
t('cleanChar strips a trailing (CONT\'D)', cleanChar("PORTIA (CONT'D)"), 'PORTIA');
t('cleanChar strips a trailing parenthetical of any kind', cleanChar('LIAM (O.S.)'), 'LIAM');
t('cleanChar collapses internal double spaces', cleanChar('DR.  AHMED'), 'DR. AHMED');
t('cleanChar trims surrounding whitespace', cleanChar('  PEG  '), 'PEG');
t('cleanChar leaves an already-clean name untouched', cleanChar('PEG'), 'PEG');

// --- recomputeScenes(): the derive-scenes-from-flags engine everything else
// (script view, Scene Work, Audio Export, merge/undo-merge) sits on ---
function line(char, sceneStart) { return { char, sceneStart }; }

setSL([line('PEG', false), line('LIAM', false), line('PEG', true), line('AHMED', false)]);
recomputeScenes();
t('recomputeScenes: line 0 is always scene 1\'s start regardless of its own flag',
  getSL().map(l => l.scene), [1, 1, 2, 2]);
t('recomputeScenes: _sceneFirst is set only on each scene\'s first line',
  getSL().map(l => l._sceneFirst), [true, false, true, false]);

// Merge: what toggleSceneStart(id) does when it flips a start line to false —
// the two scenes above should collapse into one.
setSL([line('PEG', false), line('LIAM', false), line('PEG', true), line('AHMED', false)]);
getSL()[2].sceneStart = false; // merge scene 2 into scene 1
recomputeScenes();
t('merge (sceneStart true -> false) collapses two scenes into one',
  getSL().map(l => l.scene), [1, 1, 1, 1]);

// Undo merge: flipping that same flag back should restore the EXACT original
// split — this is the whole premise undoMerge() relies on (a plain boolean
// flip has no other state to lose), and it's worth pinning down as a real
// test since it's the guarantee the whole feature is built on.
getSL()[2].sceneStart = true; // undo the merge
recomputeScenes();
t('undo-merge (flipping sceneStart back) restores the original split exactly',
  getSL().map(l => l.scene), [1, 1, 2, 2]);

// A 3-scene script, merging the MIDDLE scene into the first — the third
// scene must renumber down by one, not keep a gap.
setSL([line('A', false), line('B', true), line('C', true), line('D', false)]);
recomputeScenes();
t('sanity: 3 scenes (A|B,D|C,D split as 1,2,3,3) before any merge', getSL().map(l => l.scene), [1, 2, 3, 3]);
getSL()[1].sceneStart = false; // merge scene 2 (B) into scene 1
recomputeScenes();
t('merging the middle scene renumbers the trailing scene down, no gap',
  getSL().map(l => l.scene), [1, 1, 2, 2]);

// --- sceneFingerprint(): exact-match gate for revision carryover ---
const scriptA = [{ scene: 1, text: 'Vitals stable.' }, { scene: 1, text: 'Okay.' }, { scene: 2, text: 'I accepted the job.' }];
const scriptB = [{ scene: 1, text: 'Vitals stable.' }, { scene: 1, text: 'Okay.' }, { scene: 2, text: 'I accepted the job.' }];
const scriptC = [{ scene: 1, text: 'Vitals stable.' }, { scene: 1, text: 'Okay, fine.' }, { scene: 2, text: 'I accepted the job.' }];

t('sceneFingerprint: word-for-word identical scenes match',
  sceneFingerprint(scriptA, 1) === sceneFingerprint(scriptB, 1), true);
t('sceneFingerprint: a single changed word breaks the exact match (by design — carryover would rather lose a scene\'s work than risk misattaching it)',
  sceneFingerprint(scriptA, 1) === sceneFingerprint(scriptC, 1), false);
t('sceneFingerprint: punctuation/case noise is ignored (built on norm())',
  sceneFingerprint(scriptA, 1) === sceneFingerprint([{ scene: 1, text: 'VITALS STABLE' }, { scene: 1, text: "OKAY?" }], 1), true);
t('sceneFingerprint: different scenes of the same script never collide',
  sceneFingerprint(scriptA, 1) === sceneFingerprint(scriptA, 2), false);

// --- findMergeCandidate(): the merge-reversion-suggestion detector. Feeds
// the "This revision split Scene N back into two — merge them again like
// before?" banner — a wrong positive here would offer to merge scenes that
// were never actually one, a wrong negative would silently drop the
// suggestion the whole feature exists for. ---
function nl(id, scene, sceneFirst, text) { return { id, scene, _sceneFirst: sceneFirst, text }; }
function ol(scene, sceneFirst, text) { return { scene, _sceneFirst: sceneFirst, text }; }

const newLinesBasic = [
  nl(0, 1, true, 'Vitals stable.'),
  nl(1, 1, false, 'Okay.'),
  nl(2, 2, true, 'I accepted the job.'),
  nl(3, 2, false, 'Fuck. Thats soon.'),
  nl(4, 3, true, 'Come with me.'),
];
// This old script had scene 1 merged (originally two scenes' worth of
// dialogue) and a separate scene 2 that a normal exact match already
// claimed before findMergeCandidate ever runs — mirroring doPDF's real
// call order (it only looks at scenes the earlier exact/fuzzy passes left).
const oldLinesMerged = [
  ol(1, true, 'Vitals stable.'), ol(1, false, 'Okay.'), ol(1, false, 'I accepted the job.'), ol(1, false, 'Fuck. Thats soon.'),
  ol(2, true, 'Come with me.'),
];
const preparedBasic = [{ oldLines: oldLinesMerged, oldScenes: [1, 2], claimed: new Set([2]) }];

const found = findMergeCandidate(newLinesBasic, preparedBasic, [1, 2]);
t('findMergeCandidate: detects two adjacent unmatched new scenes that recombine into an old merged scene',
  found && { aId: found.aId, bId: found.bId, sceneNum: found.sceneNum },
  { aId: 0, bId: 2, sceneNum: 1 });

t('findMergeCandidate: no candidate when the two unmatched scenes aren\'t adjacent (1 and 3, skipping 2)',
  findMergeCandidate(newLinesBasic, preparedBasic, [1, 3]), null);

t('findMergeCandidate: no candidate when the content genuinely differs (never force a false merge)',
  findMergeCandidate(
    [nl(0, 1, true, 'Totally different line.'), nl(1, 2, true, 'Also different.')],
    preparedBasic, [1, 2]
  ), null);

t('findMergeCandidate: an already-claimed old scene is never offered, even if its text would otherwise match',
  findMergeCandidate(newLinesBasic, [{ oldLines: oldLinesMerged, oldScenes: [1, 2], claimed: new Set([1, 2]) }], [1, 2]),
  null);

// --- computeSavedUpdate(): the exact spot a bare {name,work,lines} rebuild
// once silently dropped a script's genre (and would have dropped route too)
// on every save, including the one buildScript() fires on a plain Load. ---
const dummyLine = { char: 'PEG', text: 'Vitals stable.', isMine: true, cut: false, sceneStart: true };

{
  const arr = [{ name: 'Script.pdf', genre: 'medical drama', route: 'free', work: { '1::PEG': { messages: ['x'] } }, lines: [] }];
  const { updated } = computeSavedUpdate(arr, 'Script.pdf', [dummyLine], undefined);
  t('computeSavedUpdate: saving new lines preserves an existing genre tag (the regression this guards)',
    updated[0].genre, 'medical drama');
  t('computeSavedUpdate: preserves existing route when no override is given',
    updated[0].route, 'free');
  t('computeSavedUpdate: preserves existing Scene Work untouched',
    updated[0].work, { '1::PEG': { messages: ['x'] } });
}
{
  const arr = [{ name: 'Script.pdf', genre: 'medical drama', route: 'free', work: {}, lines: [] }];
  const { updated } = computeSavedUpdate(arr, 'Script.pdf', [dummyLine], 'paid');
  t('computeSavedUpdate: an explicit routeOverride (doPDF, upload time) wins over the existing route',
    updated[0].route, 'paid');
}
t('computeSavedUpdate: a brand-new script with no override defaults to paid (the safe choice)',
  computeSavedUpdate([], 'New.pdf', [dummyLine], undefined).updated[0].route, 'paid');
t('computeSavedUpdate: a saved line\'s optional fields default to empty string / false, never undefined',
  computeSavedUpdate([], 'New.pdf', [{ char: 'X', text: 'hi' }], undefined).updated[0].lines[0],
  { char: 'X', direction: undefined, text: 'hi', before: '', after: '', isMine: false, cut: false, sceneStart: false, sceneHeading: '', sceneLabel: '', scriptScene: '', carried: false, carriedFrom: '', carriedFuzzy: false });
{
  // 500 unrelated existing scripts + saving a new one = 501 -> the oldest
  // (last in array order, since unshift always puts the current save first)
  // gets evicted and the array is capped back to 500.
  const many = Array.from({ length: 500 }, (_, i) => ({ name: `old-${i}.pdf`, lines: [] }));
  const { updated, evicted } = computeSavedUpdate(many, 'New.pdf', [dummyLine], undefined);
  t('computeSavedUpdate: stays capped at 500 scripts', updated.length, 500);
  t('computeSavedUpdate: evicts the oldest (last-in-order) script once past the cap', evicted, 'old-499.pdf');
}
t('computeSavedUpdate: no eviction below the cap', computeSavedUpdate([{ name: 'a.pdf', lines: [] }], 'New.pdf', [dummyLine], undefined).evicted, null);

// --- bestFuzzySceneMatch(): the fuzzy carryover fallback used only after an
// exact sceneFingerprint match fails — misattaching a whole scene's Scene
// Work to the wrong scene is explicitly worse than a rehearsal false-pass
// (see doPDF's own comment on FUZZY_THRESHOLD, 0.92), so the ratio math
// itself is worth pinning down, not just exercised live. ---
function scene(n, text) { return { scene: n, text }; }
const nsTokensFor = text => sceneTokens([scene(1, text)], 1);

const baseText = 'the quick brown fox jumps over the lazy dog near the old fence'; // 13 words
const oneWordChanged = 'the quick brown fox jumps over the lazy cat near the old fence'; // dog -> cat, not fuzzy-close
const twoWordsChanged = 'the quick brown fox jumps over the lazy cat near the new fence'; // + old -> new

t('bestFuzzySceneMatch: identical text is a perfect (1.0) match',
  bestFuzzySceneMatch(nsTokensFor(baseText), [{ oldLines: [scene(1, baseText)], oldScenes: [1], claimed: new Set() }]).ratio, 1);

const oneWordResult = bestFuzzySceneMatch(nsTokensFor(oneWordChanged), [{ oldLines: [scene(1, baseText)], oldScenes: [1], claimed: new Set() }]);
t('bestFuzzySceneMatch: one non-fuzzy-close word swapped in 13 lands just above the 0.92 fuzzy-carryover bar (12/13 ≈ 0.923)',
  oneWordResult.ratio >= 0.92, true);

const twoWordsResult = bestFuzzySceneMatch(nsTokensFor(twoWordsChanged), [{ oldLines: [scene(1, baseText)], oldScenes: [1], claimed: new Set() }]);
t('bestFuzzySceneMatch: two words swapped in 13 falls below the 0.92 bar (11/13 ≈ 0.846) — the caller would correctly reject this',
  twoWordsResult.ratio >= 0.92, false);

t('bestFuzzySceneMatch: an already-claimed old scene is never offered',
  bestFuzzySceneMatch(nsTokensFor(baseText), [{ oldLines: [scene(1, baseText)], oldScenes: [1], claimed: new Set([1]) }]), null);

t('bestFuzzySceneMatch: nothing overlapping at all returns null, not a false-positive scrape',
  bestFuzzySceneMatch(nsTokensFor(baseText), [{ oldLines: [scene(1, 'completely unrelated dialogue about something else')], oldScenes: [1], claimed: new Set() }]), null);

t('bestFuzzySceneMatch: picks the higher-ratio candidate among several old scenes',
  bestFuzzySceneMatch(nsTokensFor(baseText), [{
    oldLines: [scene(1, 'completely unrelated dialogue about something else'), scene(2, baseText)],
    oldScenes: [1, 2], claimed: new Set()
  }]).os, 2);

// --- carryLineFlags(): per-line isMine/cut carryover for a matched scene —
// a scene showing "carried over" used to still silently wipe which lines
// were marked hers and which were cut, on EVERY revision including a
// 100%-unchanged one. ---
function ln(char, isMine, cut) { return { char, isMine, cut }; }

{
  const oldLines = [ln('PEG', true, false), ln('LIAM', false, true)];
  const newLines = [ln('PEG', false, false), ln('LIAM', false, false)];
  carryLineFlags(oldLines, newLines);
  t('carryLineFlags: carries isMine across when the character at that position matches',
    newLines[0], { char: 'PEG', isMine: true, cut: false });
  t('carryLineFlags: carries cut across when the character at that position matches',
    newLines[1], { char: 'LIAM', isMine: false, cut: true });
}
{
  // A shifted line (an extra stage direction split differently) means the
  // character at position 0 no longer matches — must skip that pair rather
  // than hand PEG's mark to LIAM's line.
  const oldLines = [ln('PEG', true, false)];
  const newLines = [ln('LIAM', false, false)];
  carryLineFlags(oldLines, newLines);
  t('carryLineFlags: a character mismatch at a position is skipped, never misattributed',
    newLines[0], { char: 'LIAM', isMine: false, cut: false });
}
{
  // Old scene shorter than the new one (a line got added) — positions past
  // the old scene's length are left completely untouched.
  const oldLines = [ln('PEG', true, false)];
  const newLines = [ln('PEG', false, false), ln('LIAM', true, true)];
  carryLineFlags(oldLines, newLines);
  t('carryLineFlags: carries the overlapping position', newLines[0].isMine, true);
  t('carryLineFlags: never touches a new line past the old scene\'s length',
    newLines[1], { char: 'LIAM', isMine: true, cut: true });
}
t('carryLineFlags: coerces a missing/undefined isMine to false, never leaves it undefined',
  (() => { const nl = [ln('PEG', undefined, undefined)]; carryLineFlags([ln('PEG', undefined, undefined)], nl); return nl[0]; })(),
  { char: 'PEG', isMine: false, cut: false });

// --- isOverloadMsg() / isQuotaMsg(): which error gets which one-click fix in
// wkRenderError (⚡ Switch to paid & retry vs the same button under different
// copy vs a dead-end generic message). A regex edit that lets these overlap,
// or stops matching the real provider wording, silently changes which button
// — or none at all — a real error shows. ---
t('isOverloadMsg: matches Gemini\'s "high demand" overload wording', isOverloadMsg('The model is overloaded. Please try again later.'), true);
t('isOverloadMsg: matches "please try again" alone', isOverloadMsg('Please try again in a few seconds.'), true);
t('isOverloadMsg: does not match a quota error (the two must stay mutually exclusive)',
  isOverloadMsg('Free Gemini tier has no quota on this key (it reports limit 0).'), false);
t('isOverloadMsg: does not match an unrelated generic error', isOverloadMsg('Invalid API key.'), false);
t('isOverloadMsg: never throws on a missing/undefined message', isOverloadMsg(undefined), false);

t('isQuotaMsg: matches the app\'s own cleaned "no quota" message', isQuotaMsg('Free Gemini tier has no quota on this key (it reports limit 0).'), true);
t('isQuotaMsg: matches Google\'s real raw "limit: 0" wording', isQuotaMsg('You exceeded your current quota, limit: 0, please check your plan and billing details.'), true);
t('isQuotaMsg: does not match an overload error (the two must stay mutually exclusive)',
  isQuotaMsg('The model is overloaded. Please try again later.'), false);
t('isQuotaMsg: does not match an unrelated generic error', isQuotaMsg('Invalid API key.'), false);

// --- nextRetryDecision(): craftLLM's free-tier queue — "retry or give up,
// wait how long" for the one error type (overload) that's actually worth
// retrying. A subtle bug here means either giving up too early (worse
// experience than the queue was built for) or retrying forever (silently
// eats the ~50s budget the comment on FREE_RETRY_BACKOFF promises, or worse,
// never gives up at all). ---
t('sanity: FREE_RETRY_BACKOFF is the 5-try queue the comments describe', FREE_RETRY_BACKOFF, [2000, 4000, 8000, 16000, 30000]);

t('nextRetryDecision: first attempt (retries=0) waits the first backoff step and reports attempt 1 of 5',
  nextRetryDecision(0, true), { wait: 2000, attempt: 1, max: 5 });
t('nextRetryDecision: the very first real call passes _retries as undefined — treated the same as 0',
  nextRetryDecision(undefined, true), { wait: 2000, attempt: 1, max: 5 });
t('nextRetryDecision: a later attempt (retries=1) advances to the next backoff step',
  nextRetryDecision(1, true), { wait: 4000, attempt: 2, max: 5 });
t('nextRetryDecision: the last valid attempt (retries=4, the 5th try) uses the longest wait',
  nextRetryDecision(4, true), { wait: 30000, attempt: 5, max: 5 });
t('nextRetryDecision: once the queue is exhausted (retries=5) it gives up, not an infinite retry',
  nextRetryDecision(5, true), null);
t('nextRetryDecision: never retries past exhaustion even if called again (retries=6)',
  nextRetryDecision(6, true), null);
t('nextRetryDecision: a quota wall (not overload) never retries, even on the very first attempt — waiting can\'t fix a 0-quota key',
  nextRetryDecision(0, false), null);

// --- checklistCount(): feeds patternsDataCount(), the staleness check that
// decides whether the Patterns feature thinks there's enough new data since
// the last run to be worth re-querying. The comment above it in index.html
// already flags the risk this guards: the count can look unchanged while the
// underlying content changed (or vice versa), so the count itself needs to
// be right, not just plausible. ---
setScriptsCache([
  { name: 'a.pdf', work: { '1::PEG': { checklist: { verb: 'push' } }, '2::PEG': { checklist: null } } },
  { name: 'b.pdf', work: { '1::LIAM': { checklist: { verb: '', position: '', direction: '', gutCheck: '' } } } },
  { name: 'c.pdf' },
]);
t('checklistCount: counts only entries with at least one filled checklist field, skipping null checklists, all-empty checklists, and scripts with no work at all',
  checklistCount(), 1);

setScriptsCache([]);
t('checklistCount: no saved scripts at all is 0, not a crash', checklistCount(), 0);

setScriptsCache([{ name: 'd.pdf', work: { '1::X': { checklist: { gutCheck: 'yikes' } }, '2::X': { checklist: { verb: 'go' } } } }]);
t('checklistCount: counts multiple filled entries within a single script, not just one per script',
  checklistCount(), 2);

setScriptsCache([{ name: 'e.pdf', work: { '1::X': { checklist: { verb: '', position: 'early', direction: '', gutCheck: '' } } } }]);
t('checklistCount: a single filled field (position only) is enough to count as filled',
  checklistCount(), 1);

// --- genreCounts(): gates the Genre Comparison UI (needs 2+ distinct tagged
// genres) and feeds its "Tagged: X (2), Y (1)" summary line. ---
setScriptsCache([
  { name: 'a.pdf', genre: 'thriller' },
  { name: 'b.pdf', genre: 'Thriller' }, // case-sensitive on purpose — not normalized, she types it free-text
  { name: 'c.pdf', genre: '  ' }, // whitespace-only counts as untagged
  { name: 'd.pdf', genre: '' },
  { name: 'e.pdf' }, // no genre field at all
  { name: 'f.pdf', genre: 'comedy' },
]);
t('genreCounts: counts exact (case-sensitive) genre strings, skipping blank/whitespace-only/missing tags',
  genreCounts(), { thriller: 1, Thriller: 1, comedy: 1 });

setScriptsCache([{ name: 'a.pdf', genre: 'drama' }, { name: 'b.pdf', genre: ' drama ' }]);
t('genreCounts: trims surrounding whitespace before counting, so "drama" and " drama " are the same tag',
  genreCounts(), { drama: 2 });

t('genreCounts: no saved scripts at all is an empty object, not a crash',
  (setScriptsCache([]), genreCounts()), {});

// --- pickCarriedGenre(): the fix for a real bug (see git history) — revision
// carryover's placeholder write ran BEFORE computeSavedUpdate's own
// field-preserving spread, on a bare {name,work,lines} object, so a script's
// genre tag silently vanished on every revision that carried anything over.
// Confirmed live against both the common same-filename reupload and the
// cross-filename "Revision of" pick before this was split out. ---
t('pickCarriedGenre: prefers the tag already saved under THIS exact filename (the common same-filename reupload case)',
  pickCarriedGenre({ name: 'Script.pdf', genre: 'psychological thriller' }, [{ name: 'Script.pdf', genre: 'psychological thriller' }]),
  'psychological thriller');

t('pickCarriedGenre: falls back to a contributing candidate\'s tag when nothing is saved yet under the new filename (the cross-filename "Revision of" case)',
  pickCarriedGenre(undefined, [{ name: 'Draft 1.pdf', genre: 'courtroom drama' }]),
  'courtroom drama');

t('pickCarriedGenre: an existing-under-this-name tag wins over a candidate\'s, even when they differ',
  pickCarriedGenre({ name: 'Script.pdf', genre: 'kept' }, [{ name: 'Draft 1.pdf', genre: 'discarded' }]),
  'kept');

t('pickCarriedGenre: skips a blank existing tag and falls through to the candidate instead of carrying nothing',
  pickCarriedGenre({ name: 'Script.pdf', genre: '  ' }, [{ name: 'Draft 1.pdf', genre: 'noir' }]),
  'noir');

t('pickCarriedGenre: picks the FIRST candidate with a real tag when there are several (manualSource tried before sameNameMatch, same order doPDF builds `candidates` in)',
  pickCarriedGenre(undefined, [{ name: 'Draft 1.pdf', genre: '' }, { name: 'Draft 2.pdf', genre: 'heist' }]),
  'heist');

t('pickCarriedGenre: no existing entry and no candidate has a tag — empty string, not undefined/null, so the caller\'s spread (genre ? {genre} : {}) cleanly omits the field',
  pickCarriedGenre(undefined, [{ name: 'Draft 1.pdf' }, { name: 'Draft 2.pdf', genre: '' }]),
  '');

// --- cleanGemErr(): the one place a raw Gemini error becomes the message
// isOverloadMsg/isQuotaMsg/wkRenderError actually classify and show her —
// a regression here silently changes which button (if any) she gets on a
// free-tier failure, same risk as a drift in those two regexes themselves. ---
t('cleanGemErr: a 429 status always gets the friendly no-quota message, regardless of the raw message text',
  cleanGemErr(429, 'some unrelated raw text'),
  'Free Gemini tier has no quota on this key (it reports limit 0). Use the 🔒 Confidential (OpenAI) route, or enable billing on your Google AI Studio key.');

t('cleanGemErr: a non-429 status with "quota" in the message also gets the friendly message',
  cleanGemErr(400, 'You exceeded your current quota, limit: 0, please check your plan and billing details.'),
  'Free Gemini tier has no quota on this key (it reports limit 0). Use the 🔒 Confidential (OpenAI) route, or enable billing on your Google AI Studio key.');

t('cleanGemErr: "rate limit" wording (with or without a hyphen) also matches',
  cleanGemErr(400, 'Rate-limit exceeded, try again later'),
  'Free Gemini tier has no quota on this key (it reports limit 0). Use the 🔒 Confidential (OpenAI) route, or enable billing on your Google AI Studio key.');

t('cleanGemErr: an unrelated error at a non-429 status passes the raw message through unchanged',
  cleanGemErr(500, 'Internal server error'),
  'Internal server error');

t('cleanGemErr: a missing/empty message at a non-429, non-quota status falls back to "Gemini error <status>"',
  cleanGemErr(503, ''),
  'Gemini error 503');

// --- getScriptRoute(): which key (free Gemini vs paid OpenAI) a given saved
// script uses — read on every AI call that script makes, including the
// paid/free routing checks in Patterns/Genre/Tag-suggest. ---
setScriptsCache([{ name: 'A.pdf', route: 'free' }, { name: 'B.pdf' }]);
t('getScriptRoute: returns the script\'s own explicit route', getScriptRoute('A.pdf'), 'free');
t('getScriptRoute: defaults to paid (the safe choice) when a script predates the route field', getScriptRoute('B.pdf'), 'paid');
t('getScriptRoute: a script name that isn\'t saved at all also defaults to paid, not a crash', getScriptRoute('nope.pdf'), 'paid');

// --- getWork()/workKey(): the per-scene-per-character Scene Work lookup.
// Keyed by workKey(scene,char) now, but scripts saved before scenes existed
// stored a thread under the bare character name — scene 1 falls back to that
// old key so nothing already written gets orphaned by the scene-aware rewrite. ---
setScriptsCache([{ name: 'Script.pdf', work: { '2::PEG': { messages: ['scene2 breakdown'] }, 'PEG': { messages: ['pre-scenes breakdown'] } } }]);
setCurName('Script.pdf');
t('getWork: looks up by scene::char when that key exists', getWork(2, 'PEG'), { messages: ['scene2 breakdown'] });
t('getWork: scene 1 falls back to the old bare-char key when the scene-aware key is missing (pre-scenes save)',
  getWork(1, 'PEG'), { messages: ['pre-scenes breakdown'] });
t('getWork: no fallback for any OTHER scene — a pre-scenes save only ever meant scene 1',
  getWork(3, 'PEG'), null);
t('getWork: a character with no saved thread at all returns null, not a crash', getWork(1, 'LIAM'), null);
setCurName('');
setSessionWork({ 'demo|1::PEG': { messages: ['unsaved session draft'] } });
t('getWork: with no curName (an unsaved/demo session), reads from the in-memory session store instead of a saved script',
  getWork(1, 'PEG'), { messages: ['unsaved session draft'] });
setSessionWork({});

// --- currentSceneLines()/sceneText(): the scene-filter scoping logic that
// Rehearse/Read-Through (via currentSceneLines) and Scene Work's prompt
// (via sceneText) both depend on. A regression here means a rehearsal drill
// or a breakdown request silently pulls in the wrong scene's lines. ---
setSL([{ id: 0, scene: 1, char: 'A' }, { id: 1, scene: 2, char: 'B' }]);
setSceneFilter('all');
t('currentSceneLines: "all" returns every line regardless of scene', currentSceneLines().length, 2);
setSceneFilter(2);
t('currentSceneLines: filtered to one scene returns only that scene\'s lines', currentSceneLines(), [{ id: 1, scene: 2, char: 'B' }]);
setSceneFilter('all');

setSL([
  { scene: 1, char: 'PEG', direction: '', text: 'Vitals stable.', before: '', after: '', cut: false },
  { scene: 1, char: 'LIAM', direction: 'angry', text: 'Okay.', before: 'He stands.', after: '', cut: false },
  { scene: 1, char: 'CUT', direction: '', text: 'should not appear', before: '', after: '', cut: true },
]);
t('sceneText: joins a scene\'s lines with character/direction/before-after context, in order, excluding cut lines',
  sceneText(1), "PEG: Vitals stable.\nHe stands.\nLIAM (angry): Okay.");
t('sceneText: "all" matches a specific scene number when that\'s the only scene present', sceneText('all'), sceneText(1));

// --- logGroupKey(): which bucket a Coaching Log entry falls into for each of
// the four views (Date/Script/Genre/Pattern) — a regression here splits one
// script/genre/theme's notes into multiple repeated headers instead of one group. ---
setLogView('date');
t('logGroupKey date: formats the entry\'s timestamp as a human date',
  logGroupKey({ at: new Date('2026-03-05T12:00:00Z').getTime() }), 'Mar 5, 2026');
setLogView('script');
t('logGroupKey script: groups by the entry\'s tagged script name', logGroupKey({ scriptName: 'X.pdf' }), 'X.pdf');
t('logGroupKey script: an untagged (general) note groups under "General"', logGroupKey({}), 'General');
setLogView('genre');
setScriptsCache([{ name: 'X.pdf', genre: '  noir  ' }]);
t('logGroupKey genre: resolves the genre LIVE from the script\'s own current tag, trimmed — not a copy stored on the note',
  logGroupKey({ scriptName: 'X.pdf' }), 'noir');
t('logGroupKey genre: a tagged script with no genre set groups under "Ungenred"', logGroupKey({ scriptName: 'Y.pdf' }), 'Ungenred');
t('logGroupKey genre: a general (no scriptName) note also groups under "Ungenred"', logGroupKey({}), 'Ungenred');
setLogView('pattern');
t('logGroupKey pattern: groups by the entry\'s theme tag', logGroupKey({ theme: 'escalation' }), 'escalation');
t('logGroupKey pattern: an untagged note groups under "Untagged"', logGroupKey({}), 'Untagged');

// --- parsePretakeReply(): turns the model's reply for the pre-take card
// ("Draft for me") into {who,you,need}. craftLLM has no JSON-mode constraint,
// so replies can arrive bare, fenced, or wrapped in prose — and an unusable
// one must return null so the UI says so instead of filling empty fields. ---
t('parsePretakeReply: a bare JSON object parses',
  parsePretakeReply('{"who":"a nurse","you":"the doctor","need":"her to own it"}'),
  { who: 'a nurse', you: 'the doctor', need: 'her to own it' });
t('parsePretakeReply: JSON inside a ```json fence parses',
  parsePretakeReply('```json\n{"who":"a","you":"b","need":"c"}\n```'),
  { who: 'a', you: 'b', need: 'c' });
t('parsePretakeReply: JSON wrapped in chatty prose parses',
  parsePretakeReply('Sure! Here you go: {"who":"a","you":"b","need":"c"} Hope that helps.'),
  { who: 'a', you: 'b', need: 'c' });
t('parsePretakeReply: trims whitespace and turns non-string/missing fields into empty strings',
  parsePretakeReply('{"who":"  a  ","you":5}'),
  { who: 'a', you: '', need: '' });
t('parsePretakeReply: prose with no JSON at all is null', parsePretakeReply('Sure! Here you go.'), null);
t('parsePretakeReply: an object with every field empty is null (nothing usable to offer)', parsePretakeReply('{"who":"","you":"","need":""}'), null);
t('parsePretakeReply: malformed JSON is null, not a throw', parsePretakeReply('{"who": "a", '), null);
t('parsePretakeReply: empty/undefined reply is null, not a throw', parsePretakeReply(undefined), null);

// --- threadAfterBreakdownReset(): what "Start over" on the BREAKDOWN keeps.
// It used to delete the whole record, taking her gut-check answers (and, once
// they existed, the pre-take card and coach's-questions chat) down with it. ---
t('threadAfterBreakdownReset: keeps the pre-take card, checklist and coach chat; drops the conversation and draft',
  threadAfterBreakdownReset({ messages: [{ role: 'user', content: 'x' }], draft: { brk: 'a', inst: 'b' }, _revised: true,
    pretake: { who: 'w' }, checklist: { verb: 'v' }, coach: { messages: [{ role: 'user', content: 'q' }] } }),
  { messages: [], pretake: { who: 'w' }, checklist: { verb: 'v' }, coach: { messages: [{ role: 'user', content: 'q' }] } });
t('threadAfterBreakdownReset: only keeps the fields that exist',
  threadAfterBreakdownReset({ messages: [{ role: 'user', content: 'x' }], checklist: { verb: 'v' } }),
  { messages: [], checklist: { verb: 'v' } });
t('threadAfterBreakdownReset: nothing worth keeping returns null, so the record is removed outright',
  threadAfterBreakdownReset({ messages: [{ role: 'user', content: 'x' }], draft: { brk: 'a' } }), null);
t('threadAfterBreakdownReset: a missing thread is null, not a crash', threadAfterBreakdownReset(null), null);

// --- wkViewState(): every show/hide decision on the Scene Work page, as data.
// This branching is the easiest thing on the page to break (a Phase 2 button
// leaking into the coach chat, a coach tab on a whole-script run) and was only
// ever checked by hand. ---
t('wkViewState: whole-script run is breakdown-only, whatever tab was last open, and hides the tab bar',
  (({ tab, tabsVisible, chatPane, gutPane }) => ({ tab, tabsVisible, chatPane, gutPane }))(wkViewState('all', 'coach', false, 3)),
  { tab: 'breakdown', tabsVisible: false, chatPane: true, gutPane: false });
t('wkViewState: a fresh breakdown shows the casting/instinct setup, BREAK IT DOWN, and no follow-up box',
  (({ setup, followup, secondary, goLabel, phase2, redo, stumped }) => ({ setup, followup, secondary, goLabel, phase2, redo, stumped }))(wkViewState(1, 'breakdown', false, 3)),
  { setup: true, followup: false, secondary: false, goLabel: 'BREAK IT DOWN', phase2: true, redo: true, stumped: false });
t('wkViewState: once a breakdown exists the setup tucks away and the follow-up + action row appear',
  (({ setup, followup, secondary, goLabel }) => ({ setup, followup, secondary, goLabel }))(wkViewState(1, 'breakdown', true, 3)),
  { setup: false, followup: true, secondary: true, goLabel: 'SEND →' });
t('wkViewState: a fresh coach chat shows the intro and ASK ME THE QUESTIONS, never the casting setup',
  (({ coachIntro, setup, goLabel, followup }) => ({ coachIntro, setup, goLabel, followup }))(wkViewState(2, 'coach', false, 3)),
  { coachIntro: true, setup: false, goLabel: 'ASK ME THE QUESTIONS', followup: false });
t('wkViewState: the coach chat has no Phase 2 or Redo, but does have the "I\'m stumped" button',
  (({ phase2, redo, stumped }) => ({ phase2, redo, stumped }))(wkViewState(2, 'coach', true, 3)),
  { phase2: false, redo: false, stumped: true });
t('wkViewState: a coach chat that already started drops the intro',
  wkViewState(2, 'coach', true, 3).coachIntro, false);
t('wkViewState: the Gut check tab hides the chat pane and the bottom bar, shows its own pane',
  (({ chatPane, gutPane, dock }) => ({ chatPane, gutPane, dock }))(wkViewState(1, 'gut', false, 3)),
  { chatPane: false, gutPane: true, dock: false });
t('wkViewState: "Generate all scenes" is offered only on a whole-script run that has an analysis AND more than one scene',
  [wkViewState('all', 'breakdown', true, 3).genAll, wkViewState('all', 'breakdown', false, 3).genAll, wkViewState('all', 'breakdown', true, 1).genAll, wkViewState(1, 'breakdown', true, 3).genAll],
  [true, false, false, false]);
t('wkViewState: ↻ Project context is offered only on a breakdown she already has with another side linked (a fresh thread carries it in message 1 anyway)',
  [
    wkViewState(1, 'breakdown', true, 3, 1).refreshProj,
    wkViewState('all', 'breakdown', true, 3, 1).refreshProj,
    wkViewState(1, 'breakdown', true, 3, 0).refreshProj,
    wkViewState(1, 'breakdown', false, 3, 1).refreshProj,
    wkViewState(2, 'coach', true, 3, 1).refreshProj,
    wkViewState(1, 'gut', true, 3, 1).refreshProj,
  ], [true, true, false, false, false, false]);

// --- wkChat()/saveChat(): the coach chat is stored BESIDE the breakdown
// (thread.coach), so reading and writing it must never disturb the breakdown
// thread or the rest of the record (checklist, pre-take card, draft). ---
setScriptsCache([{ name: 'S.pdf', work: { '1::PEG': { messages: [{ role: 'user', content: 'b' }], checklist: { verb: 'v' }, coach: { messages: [{ role: 'user', content: 'c' }] } } } }]);
setCurName('S.pdf');
setWkTab('breakdown');
t('wkChat: on the breakdown tab returns the main thread', wkChat(1, 'PEG').messages[0].content, 'b');
setWkTab('coach');
t('wkChat: on the coach tab returns the coach chat, not the breakdown', wkChat(1, 'PEG').messages[0].content, 'c');
t('wkChat: a coach chat that hasn\'t started yet is null', wkChat(1, 'LIAM'), null);
t('wkChat: whole-script mode ignores a stale coach tab and returns the main thread',
  (setScriptsCache([{ name: 'S.pdf', work: { 'all::PEG': { messages: [{ role: 'user', content: 'story' }] } } }]), wkChat('all', 'PEG').messages[0].content), 'story');

setScriptsCache([{ name: 'S.pdf', work: { '1::PEG': { messages: [{ role: 'user', content: 'b' }], checklist: { verb: 'v' }, pretake: { who: 'w' } } } }]);
saveChat(1, 'PEG', true, { messages: [{ role: 'user', content: 'new coach' }] });
{
  const w = getScriptsCache()[0].work['1::PEG'];
  t('saveChat (coach): stores the chat beside the breakdown without touching it, the checklist, or the pre-take card',
    { coach: w.coach.messages[0].content, breakdown: w.messages[0].content, verb: w.checklist.verb, who: w.pretake.who },
    { coach: 'new coach', breakdown: 'b', verb: 'v', who: 'w' });
}
saveChat(1, 'PEG', false, { messages: [{ role: 'user', content: 'replaced' }], coach: { messages: [] } });
t('saveChat (breakdown): writes the thread it was given under the scene key',
  getScriptsCache()[0].work['1::PEG'].messages[0].content, 'replaced');

// --- COACH_PROMPT / PRETAKE_PROMPT: prompts are code — an accidental edit
// that revives a dropped question or lets the coach start answering for her
// changes behavior with no error. Pin the decisions we made. ---
t('COACH_PROMPT: states the core rule — ask, don\'t answer', COACH_PROMPT.includes('YOUR JOB IS TO ASK, NOT TO ANSWER'), true);
t('COACH_PROMPT: only answers when she explicitly says she\'s stumped', /UNLESS she explicitly asks/.test(COACH_PROMPT), true);
t('COACH_PROMPT: after she answers, it gives its own take on what she said (ask first, then a second opinion)',
  /give her YOUR TAKE on that answer/.test(COACH_PROMPT) && /BEFORE she has answered it/.test(COACH_PROMPT) && /YOUR TAKE \(agree, push back, or add\)/.test(COACH_PROMPT), true);
t('COACH_PROMPT: skipped questions are left alone, not answered for her',
  /Questions she skipped: leave them, don't nag, and don't answer them for her/.test(COACH_PROMPT), true);
t('COACH_ASK_SUFFIX: scoped to the first round — asks first, then promises its take after she answers (not a bare "don\'t answer")',
  /questions first/.test(COACH_ASK_SUFFIX) && /give me your take on my answers/.test(COACH_ASK_SUFFIX), true);
t('COACH_ASK_SUFFIX_OLD: the old wording is what existing chats carry, so it must differ from the new suffix',
  COACH_ASK_SUFFIX_OLD !== COACH_ASK_SUFFIX && COACH_ASK_SUFFIX_OLD.includes("don't answer them for me."), true);
t('COACH_TAKE_NUDGE: tells the coach to give its take on the answers that matter and not touch the ones she skipped',
  /give me your take in plain prose/.test(COACH_TAKE_NUDGE) && /Don't answer the questions I skipped/.test(COACH_TAKE_NUDGE), true);
t('COACH_PROMPT: questions 1-9 are all present', [1, 2, 3, 4, 5, 6, 7, 8, 9].every(n => new RegExp(`^${n}\\. [A-Z]`, 'm').test(COACH_PROMPT)), true);

// --- comedy model: gated questions 10/11, and prose (not a form) afterwards ---
t('COACH_PROMPT: comedy questions 10 and 11 exist and are numbered like the rest',
  [10, 11].every(n => new RegExp(`^${n}\\. [A-Z]`, 'm').test(COACH_PROMPT)), true);
t('COACH_PROMPT: the comedy block is GATED on comic material, and silent otherwise',
  /WHOSE JOKE IS THIS — ONLY if the material is comic/.test(COACH_PROMPT) && /skip this question entirely — don't ask it and don't mention it/.test(COACH_PROMPT), true);
t('COACH_PROMPT: it asks whose joke it is and what her function is in it (foil / straight person)',
  /whose it is/.test(COACH_PROMPT) && /the foil, the comedically straight person/.test(COACH_PROMPT), true);
t('COACH_PROMPT: it separates a laugh that comes from belief from one that comes from audience awareness',
  /her belief in what she's doing, or her awareness of the audience/.test(COACH_PROMPT), true);
t('COACH_PROMPT: the archetype question bans contempt and is skippable when there is no type',
  /THE NON-DEROGATORY VERSION/.test(COACH_PROMPT) && /invites contempt or gets the audience laughing AT her/.test(COACH_PROMPT) && /Skip it when the character isn't an archetype/.test(COACH_PROMPT), true);
t('COACH_PROMPT: after she answers it goes conversational — no numbered recap, no replayed format',
  /this is a conversation now, not a form/.test(COACH_PROMPT) && /no numbered recap, no headers/.test(COACH_PROMPT) && /never replay the same format you used to ask/.test(COACH_PROMPT), true);
t('COACH_PROMPT: the numbered format only comes back if she asks for the questions again',
  /Only return to the numbered format if she explicitly asks/.test(COACH_PROMPT), true);
t('CRAFT_PROMPT: comedy rule — the joke belongs to the scene, contempt kills it, commitment not volume',
  /the joke belongs to the scene, not to the actor/.test(CRAFT_PROMPT) && /contempt kills the joke/.test(CRAFT_PROMPT) && /Comic size is commitment, not volume/.test(CRAFT_PROMPT), true);

// --- the three reads Doug gave on Crazy Rich Asians that our own analysis did
// not reach: what makes a tape entertaining, the image before the first line,
// what the beat COSTS her, and who is owed deference. Pinned so a later prompt
// edit can't quietly drop them.
t('CRAFT_PROMPT: opens with a third north-star line — what makes this tape worth watching',
  /THEN NAME WHAT'S WATCHABLE/.test(CRAFT_PROMPT) && /Feeling is not entertainment/.test(CRAFT_PROMPT) && /A tape gets watched before it gets listened to/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: the structure lens names a RANK pair, not just the value pair',
  /name the RANK pair separately/.test(CRAFT_PROMPT) && /who is owed deference when the scene opens/.test(CRAFT_PROMPT) && /Want and rank are different engines/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: homework carries THE ENTRANCE — the image before she speaks, and what it has to say',
  /- THE ENTRANCE: what the audience sees before she speaks/.test(CRAFT_PROMPT) && /what would look cheap standing next to it/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: every beat names what it COSTS her, and a free beat is called out as nothing',
  /Cost: \[what this costs her to do/.test(CRAFT_PROMPT) && /a beat that costs HER nothing is a beat about nothing/.test(CRAFT_PROMPT), true);
t('COACH_PROMPT: Q2 separates what the audience FEELS from what makes her worth watching',
  /what makes her worth watching — feeling is not entertainment/.test(COACH_PROMPT), true);
t('COACH_PROMPT: Q5 asks the rank question alongside what she is doing to the partner',
  /And the RANK, which is a different question/.test(COACH_PROMPT) && /one who is asking/.test(COACH_PROMPT), true);

t('CRAFT_PROMPT: a beat whose price is the same whoever is opposite her is called out as a fake partner',
  /if the price would be the same no matter who was standing in front of her, the partner is decoration/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: watchability must come from what she DOES, not from playing to the camera',
  /It comes from what she DOES, never from what she SHOWS/.test(CRAFT_PROMPT) && /that is a mug, not a watch/.test(CRAFT_PROMPT), true);

// --- The genre contract (2026-11-29, from Doug's ZOE/body-horror note). The
// breakdown was character-true and genre-silent: genre lived in ONE bullet of
// WHAT'S LOCKED, so it came back as setting. These pins keep it a rule that
// applies to every scene, and keep the named genre from being softened.
t('CRAFT_PROMPT: fourth opener is the GENRE CONTRACT and it covers every scene, not the genre-y ones',
  /THEN NAME THE GENRE CONTRACT/.test(CRAFT_PROMPT) && /every scene has to \[/.test(CRAFT_PROMPT) && /including the scenes where nothing genre-specific happens/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: the named genre is never softened into a neighbouring one',
  /"psychological" is not "body horror"/.test(CRAFT_PROMPT) && /"thriller" is not "body horror"/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: the genre transgression is welcomed, not endured',
  /she WELCOMES the intimacy that is one notch wrong/.test(CRAFT_PROMPT) && /aversion at the first prickle deletes the genre/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: the fourth nine-actor check is the genre-blind read',
  /THE GENRE-BLIND READ/.test(CRAFT_PROMPT) && /the genre exists to punish it/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: framing/proximity is a production swing, not just a lens choice',
  /Framing \/ proximity — how close the camera sits is a genre instrument/.test(CRAFT_PROMPT), true);

// The answer boxes (and each box's "I'm stumped") are built by parsing the
// coach's numbered questions, so 10 and 11 have to survive that parser or the
// comedy questions arrive with nowhere to answer them.
const COMEDY_REPLY = [
  '9. SINGLE-CAMERA PROBLEMS — none here, skip.',
  '10. WHOSE JOKE IS THIS — the joke is on the bouncer; you are the foil.',
  '   a) She is the straight person inside an absurd world.',
  '11. THE NON-DEROGATORY VERSION — the version nine actors play is the sneering socialite.',
].join('\n');
t('parseCoachQuestions: picks up comedy question 10 with its name',
  parseCoachQuestions(COMEDY_REPLY).find(q => q.n === 10)?.name, 'WHOSE JOKE IS THIS');
t('parseCoachQuestions: picks up comedy question 11 (hyphenated name intact)',
  parseCoachQuestions(COMEDY_REPLY).find(q => q.n === 11)?.name, 'THE NON-DEROGATORY VERSION');
t('parseCoachQuestions: sub-parts under a question are folded into that question, not lost',
  /straight person inside an absurd world/.test(parseCoachQuestions(COMEDY_REPLY).find(q => q.n === 10).text), true);

// A numbered "TAKES" question ("which take should I send?") was deliberately
// dropped — that decision is hers alone (Doug's protocol: pick one, send it,
// flip a coin). Pinned as intent now that 10 is the comedy question instead of
// as a number, so adding a question later can't smuggle takes-selection back in.
t('COACH_PROMPT: no "which take" question — that decision stays hers, not the coach\'s',
  /which take/i.test(COACH_PROMPT) || /^10\.\s*TAKES/m.test(COACH_PROMPT), false);
t('COACH_PROMPT: bait-and-switch is conditional — only asked when the scene has a flip',
  /BAIT-AND-SWITCH — ONLY if the scene actually has a flip/.test(COACH_PROMPT), true);
t('COACH_PROMPT: questions must be grounded in actual lines, not generic', /point at actual lines/.test(COACH_PROMPT), true);
t('PRETAKE_PROMPT: asks for the who/you/need JSON shape parsePretakeReply expects',
  PRETAKE_PROMPT.includes('{"who":"...","you":"...","need":"..."}'), true);
t('PRETAKE_PROMPT: keeps lines she already wrote (collaborate, don\'t overwrite)', /return it unchanged unless her note says to change it/.test(PRETAKE_PROMPT), true);

// --- looksLikeUnsplitScenes(): the parser found no scene breaks in a script
// that's too long to be one short scene — Scene Work would send it all as
// "Scene 1" and the AI would blend them (a compass from one scene, an unspoken
// offer from another). ---
const mk = (n, scene, cut) => Array.from({ length: n }, () => ({ scene, cut: !!cut }));
t('looksLikeUnsplitScenes: 14 lines, all one scene — flagged', looksLikeUnsplitScenes(mk(14, 1)), true);
t('looksLikeUnsplitScenes: exactly 12 live lines (the threshold) — flagged', looksLikeUnsplitScenes(mk(12, 1)), true);
t('looksLikeUnsplitScenes: 11 lines — too short to worry about', looksLikeUnsplitScenes(mk(11, 1)), false);
t('looksLikeUnsplitScenes: a script that already has 2+ scenes is never flagged', looksLikeUnsplitScenes([...mk(10, 1), ...mk(10, 2)]), false);
t('looksLikeUnsplitScenes: cut lines don\'t count toward the length', looksLikeUnsplitScenes([...mk(8, 1), ...mk(10, 1, true)]), false);
t('looksLikeUnsplitScenes: missing/empty input is false, not a crash', [looksLikeUnsplitScenes(undefined), looksLikeUnsplitScenes([])], [false, false]);

// --- extractCompassOffer(): reads each scene's COMPASS / UNSPOKEN OFFER out of
// its saved breakdown for the "by scene" summary (no AI call). ---
t('extractCompassOffer: reads both lines from the standard opener',
  extractCompassOffer('COMPASS: FIGHT — to shock everyone into submission.\nUNSPOKEN OFFER: I will burn my life down for us.\n\n## 1. THE PERSON'),
  { compass: 'FIGHT — to shock everyone into submission.', offer: 'I will burn my life down for us.' });
t('extractCompassOffer: tolerates **bold** markers around the label and the text',
  extractCompassOffer('**COMPASS:** FIGHT-leaning — to hook her.\n**UNSPOKEN OFFER:** *stay with me.*'),
  { compass: 'FIGHT-leaning — to hook her.', offer: 'stay with me.' });
t('extractCompassOffer: finds them below an intro line, case-insensitively',
  extractCompassOffer('Here is the read.\n\ncompass: FUCK dressed as FIGHT — x\nUnspoken Offer: y'),
  { compass: 'FUCK dressed as FIGHT — x', offer: 'y' });
t('extractCompassOffer: one missing line is null, the other still comes through',
  extractCompassOffer('COMPASS: FIGHT — x\n\n## THE PERSON'), { compass: 'FIGHT — x', offer: null });
t('extractCompassOffer: a reply with neither (a follow-up, or a story analysis) is both null',
  extractCompassOffer('Sure — take me through beat 3.'), { compass: null, offer: null });
t('extractCompassOffer: missing/undefined reply is both null, not a crash', extractCompassOffer(undefined), { compass: null, offer: null });
t('extractCompassOffer: a label mentioned mid-sentence is not mistaken for the opener',
  extractCompassOffer('The compass: is hard to name here.'), { compass: null, offer: null });

// --- the "don't blend scenes" rule in the prompts ---
t('CRAFT_PROMPT: tells the model not to blend multiple scenes and to give each its own compass + offer',
  /ONE SCENE PER BREAKDOWN/.test(CRAFT_PROMPT) && /COMPASS and an UNSPOKEN OFFER for EACH scene/.test(CRAFT_PROMPT), true);
t('COACH_PROMPT: flags multi-scene sides and asks about the first scene only', /MORE than one scene/.test(COACH_PROMPT) && /FIRST scene only/.test(COACH_PROMPT), true);

// --- long speeches mean few LINES for lots of text: the lines-only bar let a
// monologue-heavy multi-scene packet slip through (her real script did) ---
const longSpeech = n => Array.from({ length: n }, () => ({ scene: 1, text: Array(100).fill('word').join(' ') }));
t('looksLikeUnsplitScenes: only 3 lines, but ~300 words of speeches in one scene — flagged', looksLikeUnsplitScenes(longSpeech(3)), true);
t('looksLikeUnsplitScenes: 2 short lines, few words — not flagged', looksLikeUnsplitScenes([{ scene: 1, text: 'hi there' }, { scene: 1, text: 'hello' }]), false);

// --- parseSceneBreaks(): reads the AI's proposed scene starts. A bad proposal
// must never corrupt the script's scene structure, so everything unusable is
// dropped rather than trusted. ---
t('parseSceneBreaks: reads a clean proposal, sorted',
  parseSceneBreaks('{"breaks":[{"line":9,"reason":"cut to the hotel"},{"line":4,"reason":"time jump"}]}', 12),
  [{ line: 4, reason: 'time jump' }, { line: 9, reason: 'cut to the hotel' }]);
t('parseSceneBreaks: tolerates a code fence and chatty prose around the JSON',
  parseSceneBreaks('Sure!\n```json\n{"breaks":[{"line":5,"reason":"new room"}]}\n```', 10), [{ line: 5, reason: 'new room' }]);
t('parseSceneBreaks: never accepts line 1 (always a scene start already) or a line past the end',
  parseSceneBreaks('{"breaks":[{"line":1},{"line":99},{"line":6}]}', 10), [{ line: 6, reason: '' }]);
t('parseSceneBreaks: drops duplicates, fractions, and non-numeric lines',
  parseSceneBreaks('{"breaks":[{"line":3},{"line":3},{"line":4.5},{"line":"x"},{"line":null}]}', 10), [{ line: 3, reason: '' }]);
t('parseSceneBreaks: an empty proposal means one continuous scene', parseSceneBreaks('{"breaks":[]}', 10), []);
t('parseSceneBreaks: garbage or missing replies are empty, not a throw',
  [parseSceneBreaks('no json here', 10), parseSceneBreaks(undefined, 10), parseSceneBreaks('{"breaks":"nope"}', 10)], [[], [], []]);

// --- the beats rule: "an unbroken chain of steps" (her feedback: beats skipped
// lines — Beat 1 ended at "She exits", Beat 2 started at "Don't.") ---
t('CRAFT_PROMPT: beats are one unbroken chain — first to last line, no gaps or overlap',
  /ONE UNBROKEN CHAIN OF STEPS/.test(CRAFT_PROMPT) && /no line skipped, no gap, no overlap/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: each beat names where it starts and ends, and hands off into the next',
  /\[first words of its opening line\] → \[last words of its closing line\]/.test(CRAFT_PROMPT) && /Hand-off:/.test(CRAFT_PROMPT), true);
t('SCENEBREAK_PROMPT: asks for the {"breaks":[{line,reason}]} shape, never line 1, and is conservative',
  SCENEBREAK_PROMPT.includes('{"breaks":[{"line":N,"reason":"short reason"}]}') && /Never include line 1/.test(SCENEBREAK_PROMPT) && /conservative/.test(SCENEBREAK_PROMPT), true);

// --- joinRowItems(): PDF text -> rows. A real side (Charlotte_side_3.pdf)
// stores every LETTER as its own item, and the old join(' ') handed the AI
// "C H A R L O T T E   S I D E". Only a real gap between items is a word gap. ---
const glyphs = (str, x0 = 0, w = 6) => [...str].map((c, i) => ({ x: x0 + i * w, w, s: c }));
t('joinRowItems: letter-per-item text (touching glyphs) joins into words, not "C H A R L O T T E"',
  joinRowItems([...glyphs('CHARLOTTE'), { x: 54, w: 6, s: ' ' }, ...glyphs('SIDE', 60)]), 'CHARLOTTE SIDE');
t('joinRowItems: whole-word items with a gap between them still get a space',
  joinRowItems([{ x: 0, w: 30, s: 'Hello' }, { x: 40, w: 30, s: 'world' }]), 'Hello world');
t('joinRowItems: an explicit space item is respected, not doubled',
  joinRowItems([{ x: 0, w: 30, s: 'Hello' }, { x: 30, w: 6, s: ' ' }, { x: 36, w: 30, s: 'world' }]), 'Hello world');
t('joinRowItems: items that touch (kerned pairs) are glued', joinRowItems([{ x: 0, w: 12, s: 'AB' }, { x: 12, w: 6, s: 'C' }]), 'ABC');
t('joinRowItems: a single item and an empty row are fine', [joinRowItems([{ x: 0, w: 10, s: 'Hi' }]), joinRowItems([])], ['Hi', '']);

// --- cleanPageText(): furniture removed before a page reaches the AI ---
t('cleanPageText: drops a page number at the top edge of the page ("22..")', cleanPageText('22..\nABBY\nHi.'), 'ABBY\nHi.');
t('cleanPageText: drops a stray (CONT’D) / CONTINUED: row anywhere',
  cleanPageText('ABBY\nHi.\n(CONT’D)\nABBY\nThere.\nCONTINUED:'), 'ABBY\nHi.\nABBY\nThere.');
t('cleanPageText: leaves a numeric dialogue line in the middle of the page alone',
  cleanPageText('A\nB\nC\nCHARLOTTE\n3.\nD\nE\nF'), 'A\nB\nC\nCHARLOTTE\n3.\nD\nE\nF');
t('cleanPageText: a character cue that merely contains CONT’D is left to cleanChar, not deleted',
  cleanPageText('ABBY (CONT’D)\nHi.'), 'ABBY (CONT’D)\nHi.');

// --- two-column (bilingual) sides: HATCH/RUONAN arrive as Chinese in the left
// column, English in the right, a cue above each, plus red START/END SC markers.
// Row-by-row that glues the two languages into one line, so a page is split at
// its gutter and only the column she reads is kept. ---
t('isSidesFurniture: the red START/END SC markers, continue:, (MORE) are not script',
  ['START SC.1', 'END SC.3', 'start sc 2', 'continue:', '(MORE)'].map(x=>isSidesFurniture(x)),
  [true, true, true, true, true]);
t('isSidesFurniture: the "RUONAN 3/8" header is not script',
  ['RUONAN 3/8', '  '].map(x=>isSidesFurniture(x)), [true, true]);
t('isSidesFurniture: a page number is only furniture as a WHOLE ROW',
  [isSidesFurniture('57.',true), isSidesFurniture('57.',false)], [true, false]);
t('isSidesFurniture: a lone "." glyph is punctuation, never furniture (it ate every full stop once)',
  isSidesFurniture('.'), false);
t('isSidesFurniture: real script — a cue and a line of dialogue — is left alone',
  ['LIN (O.S.)', 'Open the door. Why is it', 'A beat.', 'INT. CHINESE APARTMENT'].map(x=>isSidesFurniture(x)),
  [false, false, false, false]);

const twoColRow = () => [
  { x: 108, w: 192, s: '为什么门锁了？打开，我要上厕所。' },
  { x: 332, w: 175, s: 'Open the door. Why is it locked? Open it. I need to use the toilet.' },
];
t('rowColumnGap: a bilingual row reports the gap between its two columns',
  rowColumnGap(twoColRow(), 612), { gap: 32, left: 300, right: 332 });
t('rowColumnGap: a full-width action row has one item and no gutter', rowColumnGap([{ x: 108, w: 434, s: 'RUONAN sinks into the tub.' }], 612), null);
t('rowColumnGap: a normal single-column dialogue row (one run) has no gutter',
  rowColumnGap([{ x: 180, w: 238, s: 'It was locked on its own.' }], 612), null);
t('rowColumnGap: a word gap that does not straddle the page middle is not a gutter',
  rowColumnGap([{ x: 108, w: 92, s: 'RATTLE.' }, { x: 216, w: 120, s: 'The doorknob jerks.' }], 612), null);
t('rowColumnGap: touching columns (gap under COL_GAP_MIN) stay one run — no silent split',
  rowColumnGap([{ x: 108, w: 200, s: '中文' }, { x: 316, w: 100, s: 'English' }], 612), null);

// A bilingual page, shaped like the real HATCH sides: full-width action, a cue
// printed above EACH column, ideographs left, English right, and a flush-left
// action line that is short enough to look like a left-column row.
const biPage = () => ({ width: 612, rows: [
  [{ x: 108, w: 322, s: 'INT. CHINESE APARTMENT - BATHROOM - LATE NIGHT' }],
  [{ x: 108, w: 434, s: 'RUONAN sinks deep into the tub, only her nose above water.' }],
  [{ x: 176, w: 70, s: 'LIN (O.S.)' }, { x: 400, w: 70, s: 'LIN (O.S.)' }],
  [{ x: 108, w: 192, s: '为什么门锁了？打开，我要上厕所。' }],
  [{ x: 332, w: 175, s: 'Open the door. Why is it' }],
  [{ x: 332, w: 182, s: 'locked? Open it. I need to' }],
  [{ x: 332, w: 105, s: 'use the toilet.' }],
  [{ x: 108, w: 112, s: 'unlock the door.' }],
  [{ x: 252, w: 42, s: 'RUONAN' }],
  [{ x: 180, w: 175, s: 'It was locked on its own.' }],
] });
t('pageColumnBand: the gutter sits between the ideograph column and the Latin column',
  pageColumnBand(biPage()), { start: 300, end: 332 });
t('pageCjkSide: the CJK column is named so the buttons can be labelled',
  pageCjkSide(biPage(), pageColumnBand(biPage())), 'left');
t('renderPageText right: keeps the English line once, drops the ideographs, keeps every action line',
  renderPageText(biPage(), 'right'),
  'INT. CHINESE APARTMENT - BATHROOM - LATE NIGHT\nRUONAN sinks deep into the tub, only her nose above water.\n'+
  'LIN (O.S.)\nOpen the door. Why is it\nlocked? Open it. I need to\nuse the toilet.\nunlock the door.\n'+
  'RUONAN\nIt was locked on its own.\n');
t('renderPageText left: the mirror — ideographs kept, the English translation column dropped',
  renderPageText(biPage(), 'left'),
  'INT. CHINESE APARTMENT - BATHROOM - LATE NIGHT\nRUONAN sinks deep into the tub, only her nose above water.\n'+
  'LIN (O.S.)\n为什么门锁了？打开，我要上厕所。\nunlock the door.\nRUONAN\nIt was locked on its own.\n');
t('renderPageText both: unchanged behaviour — doubled cue, both languages',
  renderPageText(biPage(), 'both').split('\n')[2], 'LIN (O.S.) LIN (O.S.)');
t('renderPageText: a flush-left action line is never dropped as the other column',
  renderPageText(biPage(), 'right').includes('unlock the door.'), true);
t('renderPageText: a line with no translation twin keeps its cue (RUONAN is centred, left of the gutter)',
  renderPageText(biPage(), 'right').includes('RUONAN\nIt was locked on its own.'), true);

const oneCol = () => ({ width: 612, rows: [
  [{ x: 108, w: 322, s: 'INT. KITCHEN - NIGHT' }],
  [{ x: 108, w: 434, s: 'She pours the coffee and waits.' }],
  [{ x: 266, w: 60, s: 'ABBY' }],
  [{ x: 180, w: 238, s: 'You took your time.' }],
  [{ x: 108, w: 150, s: 'A beat.' }],
  [{ x: 266, w: 60, s: 'LIAM' }],
  [{ x: 180, w: 200, s: 'The traffic was a war.' }],
] });
t('pageColumnBand: an ordinary one-column script has no gutter (no question asked on every upload)',
  pageColumnBand(oneCol()), null);
t('columnStats: bilingual pages are flagged; a plain script is not',
  [columnStats([biPage()]).twoCol, columnStats([oneCol()]).twoCol, columnStats([oneCol()]).twoColPages],
  [true, false, 0]);
t('columnStats: the CJK side is reported once per bilingual page',
  [columnStats([biPage()]).leftCJK, columnStats([biPage()]).rightCJK], [1, 0]);

// --- isSlugline()/filterHeadings(): on that same side the AI turned ONE scene
// into THREE by flagging "(CONT'D)" and repeating the slugline on page 2. ---
t('isSlugline: real sluglines, with scene numbers and slash forms',
  ['INT. KITCHEN - NIGHT', 'EXT. STREET - DAY', '12A INT. HOUSE', 'INT./EXT. CAR - DAY', 'I/E. CAR'].map(isSlugline), [true, true, true, true, true]);
t('isSlugline: a title, a CONT’D, or prose is not a slugline',
  ['CHARLOTTE SIDE #3', '(CONT’D)', 'Interesting choice.', ''].map(isSlugline), [false, false, false, false]);
const SRC = 'CHARLOTTE SIDE #3\nINT. KITCHEN/DINING ROOM - MORRISON HOUSE - NIGHT\nCharlotte pours.\n';
t('filterHeadings: keeps the one real slugline; drops a title, a (CONT’D), and the same slugline repeated on the next page',
  filterHeadings([{ heading: 'CHARLOTTE SIDE #3' }, { heading: 'INT. KITCHEN/DINING ROOM - MORRISON HOUSE - NIGHT' }, { char: 'A', text: 'x' },
    { heading: '(CONT’D)' }, { char: 'B', text: 'y' }, { heading: 'INT. KITCHEN/DINING ROOM - MORRISON HOUSE - NIGHT' }, { char: 'A', text: 'z' }], SRC)
    .filter(l => l.heading).map(l => l.heading),
  ['INT. KITCHEN/DINING ROOM - MORRISON HOUSE - NIGHT']);
t('filterHeadings: a genuinely different second slugline is kept (a real scene change)',
  filterHeadings([{ heading: 'INT. KITCHEN - NIGHT' }, { char: 'A', text: 'x' }, { heading: 'EXT. ROOF - DAY' }, { char: 'B', text: 'y' }], 'INT. KITCHEN - NIGHT\nEXT. ROOF - DAY').filter(l => l.heading).length, 2);
t('filterHeadings: a slugline the AI invented (not in the PDF text) is dropped',
  filterHeadings([{ heading: 'INT. BASEMENT - NIGHT' }, { char: 'A', text: 'x' }], 'INT. KITCHEN - NIGHT').filter(l => l.heading).length, 0);
t('filterHeadings: with no source text (OCR\'d pages) it still drops non-sluglines but trusts real-looking ones',
  filterHeadings([{ heading: '(CONT’D)' }, { heading: 'INT. KITCHEN - NIGHT' }], null).map(l => l.heading), ['INT. KITCHEN - NIGHT']);
t('filterHeadings: dialogue and action elements pass through untouched, in order',
  filterHeadings([{ char: 'A', text: 'x' }, { action: 'She sits.' }, { char: 'B', text: 'y' }], SRC), [{ char: 'A', text: 'x' }, { action: 'She sits.' }, { char: 'B', text: 'y' }]);

// --- PROJECTS: several sides linked by a shared `project` name (Charlotte
// #1/#2/#3, or Charlotte in October and Abby in November). ---
t('commonNamePrefix: "Charlotte_side_1/2/3.pdf" -> "Charlotte"',
  commonNamePrefix(['Charlotte_side_1.pdf', 'Charlotte_side_2.pdf', 'Charlotte_side_3.pdf']), 'Charlotte');
t('commonNamePrefix: spaces and a trailing number/word are trimmed ("Pearl Hotel Sides 1 / 2")',
  commonNamePrefix(['Pearl Hotel Sides 1.pdf', 'Pearl Hotel Sides 2.pdf']), 'Pearl Hotel');
t('commonNamePrefix: case-insensitive match', commonNamePrefix(['CHARLOTTE side 1.pdf', 'Charlotte side 2.pdf']), 'CHARLOTTE');
t('commonNamePrefix: unrelated names have no shared start — empty, so no project is invented',
  [commonNamePrefix(['Alpha.pdf', 'Beta.pdf']), commonNamePrefix(['A_1.pdf', 'A_2.pdf'])], ['', '']);
t('commonNamePrefix: a single file or nothing is empty', [commonNamePrefix(['Charlotte.pdf']), commonNamePrefix([]), commonNamePrefix(undefined)], ['', '', '']);

const L = (char, extra) => ({ char, text: 'line', ...extra });
const sideA = { name: 'Charlotte_side_1.pdf', project: 'Charlotte', genre: '', lines: [L('CHARLOTTE', { isMine: true }), L('ABBY'), L('CHARLOTTE (CONT’D)')] };
const sideB = { name: 'Charlotte_side_2.pdf', project: 'Charlotte', genre: 'psychological thriller', lines: [L('CHARLOTTE'), L('MAN'), L('ABBY', { cut: true })] };
t('projectCharacters: every character across the sides with how many sides they appear in, most-frequent first (cut lines and CONT’D cues handled)',
  projectCharacters([sideA, sideB]), [{ char: 'CHARLOTTE', sides: 2 }, { char: 'ABBY', sides: 1 }, { char: 'MAN', sides: 1 }]);
t('projectCharacters: no scripts is empty', projectCharacters([]), []);
t('projectGenre: the first non-empty tag among the members', projectGenre([sideA, sideB]), 'psychological thriller');
t('projectGenre: none tagged is empty', projectGenre([{ genre: '' }, {}]), '');
t('projectNames: distinct project names in first-seen order', projectNames([{ project: 'B' }, { project: 'A' }, { project: 'B' }, {}]), ['B', 'A']);
t('playingChars: the characters on the lines she marked, de-duplicated, cut lines ignored',
  playingChars([L('ABBY', { isMine: true }), L('CHARLOTTE'), L('ABBY (CONT’D)', { isMine: true }), L('MAN', { isMine: true, cut: true })]), ['ABBY']);
t('projectDigest: the OTHER sides\' dialogue only, labelled by file, cut lines skipped',
  projectDigest([sideA, sideB], 'Charlotte_side_1.pdf', 1000), '— Charlotte_side_2.pdf\nCHARLOTTE: line\nMAN: line');
t('projectDigest: each side is capped so a long side can\'t flood the prompt',
  projectDigest([{ name: 'X', lines: [{ char: 'A', text: 'x'.repeat(500) }] }], 'other', 50).includes('…'), true);
t('projectDigest: no other sides (or only empty ones) is an empty string',
  [projectDigest([sideA], 'Charlotte_side_1.pdf', 100), projectDigest([{ name: 'E', lines: [] }], 'x', 100)], ['', '']);
// HATCH/RUONAN (2026-11-30): the digest was dialogue-only and capped at 2,500
// chars a side, so a 9-page side arrived as scenes 40-41 with the scenes the
// context was actually for silently cut. Both are pinned now.
t('projectDigest: action/direction rides along with the dialogue (the syringe in the coffee is context, not decoration)',
  projectDigest([{ name: 'R', lines: [{ char: 'ZOE', before: 'Zoe turns her back.', text: 'So, the postdoc.' }] }], 'Z'),
  '— R\nZoe turns her back.\nZOE: So, the postdoc.');
t('projectDigest: a normal 9-page side now arrives WHOLE on the defaults (2,500 silently cut it mid-packet)',
  (d => [d.includes('CUT'), d.length > 9000])(projectDigest([{ name: 'R', lines: [{ char: 'RUONAN', text: 'x'.repeat(9000) }] }], 'Z')), [false, true]);
t('projectDigest: when the per-side cap does bite it says how much was dropped instead of a bare ellipsis',
  (d => [d.includes('CUT'), d.includes('only the first 12000'), d.includes('more were dropped')])(projectDigest([{ name: 'R', lines: [{ char: 'RUONAN', text: 'x'.repeat(13000) }] }], 'Z')), [true, true, true]);
t('projectDigest: the project-wide cap stops several long sides flooding every first message',
  (() => {
    const two = projectDigest([{ name: 'A', lines: [{ char: 'X', text: 'x'.repeat(20000) }] }, { name: 'B', lines: [{ char: 'Y', text: 'y'.repeat(20000) }] }], 'Z', 12000, 24000);
    return [two.includes('project context limit'), two.includes('this side is incomplete'), two.length <= 24200];
  })(), [true, true, true]);
t('pickCarriedProject: keeps the project already on this filename; else a contributing candidate\'s; else empty (revision carryover must not drop the link — same bug class as genre)',
  [pickCarriedProject({ project: 'P' }, [{ project: 'Q' }]), pickCarriedProject(undefined, [{}, { project: 'Q' }]), pickCarriedProject(undefined, [{}])], ['P', 'Q', '']);
t('computeSavedUpdate: saving lines preserves the project link (it rides along like genre)',
  computeSavedUpdate([{ name: 'S.pdf', project: 'Charlotte', genre: 'noir', lines: [] }], 'S.pdf', [{ char: 'A', text: 'hi' }], undefined).updated[0].project, 'Charlotte');
setScriptsCache([{ name: 'a', project: 'P', genre: 'noir' }, { name: 'b', project: 'P', genre: 'noir' }, { name: 'c', project: 'P', genre: 'noir' }, { name: 'd', genre: 'comedy' }]);
t('computeSavedUpdate: saving lines preserves the "it\'s one scene" confirmation (it rides along like genre/project)',
  computeSavedUpdate([{ name: 'S.pdf', oneScene: true, lines: [] }], 'S.pdf', [{ char: 'A', text: 'hi' }], undefined).updated[0].oneScene, true);
t('genreCounts: a project\'s three sides count once, not three times', genreCounts(), { noir: 1, comedy: 1 });

// --- charKey()/roleOptions(): "I'm playing…" must treat Charlotte, CHARLOTTE,
// "CHARLOTTE " and "CHARLOTTE (CONT'D)" as one person. The dropdown used to list
// the variants separately, so picking one silently missed the others' lines
// (reproduced with Charlotte_side_3.pdf). ---
t('charKey: case, trailing space, CONT’D and stray punctuation all collapse to one identity',
  ['Charlotte', 'CHARLOTTE', 'CHARLOTTE ', 'CHARLOTTE (CONT’D)', 'charlotte:', '  Charlotte  '].map(charKey), Array(6).fill('CHARLOTTE'));
t('charKey: different people stay different; missing is empty', [charKey('ABBY') === charKey('CHARLOTTE'), charKey(undefined)], [false, '']);
t('roleOptions: one entry per character however it was spelled, first-seen order, cut lines ignored',
  roleOptions([{ char: 'CHARLOTTE' }, { char: 'ABBY' }, { char: 'Charlotte' }, { char: 'ABBY (CONT’D)' }, { char: 'MAN', cut: true }]), ['CHARLOTTE', 'ABBY']);
t('roleOptions: no lines is empty', roleOptions([]), []);

// --- sideLabelFromFilename(): "Charlotte_side_3.pdf" is side 3, not just "Scene 1" ---
t('sideLabelFromFilename: finds the side/scene number in common filename styles',
  ['Charlotte_side_3.pdf', 'Charlotte SIDE #3.pdf', 'Pearl Hotel - Scene 12.pdf', 'sides2.pdf'].map(n => sideLabelFromFilename(n, '')),
  ['Side 3', 'Side 3', 'Scene 12', 'Side 2']);
t('sideLabelFromFilename: keeps the slugline after the side label', sideLabelFromFilename('Charlotte_side_3.pdf', 'INT. KITCHEN - NIGHT'), 'Side 3 — INT. KITCHEN - NIGHT');
t('sideLabelFromFilename: a filename with no side/scene number gets no label (falls back to the slugline)',
  [sideLabelFromFilename('Charlotte.pdf', 'INT. X'), sideLabelFromFilename('Inside_9.pdf', ''), sideLabelFromFilename(undefined, '')], ['', '', '']);

// --- the coach's questions as answerable cards (parseCoachQuestions /
// buildCoachAnswerMessage): she wants each question in front of her with the
// option — not an obligation — to respond. ---
const COACH_REPLY = "Let's focus on Charlotte in the Morrison kitchen with Abby.\n\n1. GENRE / TONE — Breakdown calls out *The Housemaid*. Where are the ceiling and floor?\n\n2. AUDIENCE RESPONSE — In one sentence, what should the audience feel?\n\n3. THE SCENE'S JOB — Why does this scene exist?\n\n9. SINGLE-CAMERA PROBLEMS — What business will you add?";
t('parseCoachQuestions: pulls each numbered question with its short name, keeping the coach\'s numbering (8 skipped when there\'s no flip)',
  parseCoachQuestions(COACH_REPLY).map(q => [q.n, q.name]), [[1, 'GENRE / TONE'], [2, 'AUDIENCE RESPONSE'], [3, "THE SCENE'S JOB"], [9, 'SINGLE-CAMERA PROBLEMS']]);
t('parseCoachQuestions: the question text follows the dash, the orienting line is not a question',
  parseCoachQuestions(COACH_REPLY)[0].text, 'Breakdown calls out *The Housemaid*. Where are the ceiling and floor?');
t('parseCoachQuestions: tolerates **bold** names and "1)" numbering',
  parseCoachQuestions('**1. GENRE / TONE** — what show?\n\n2) AUDIENCE RESPONSE: how should they feel?').map(q => [q.n, q.name, q.text]),
  [[1, 'GENRE / TONE', 'what show?'], [2, 'AUDIENCE RESPONSE', 'how should they feel?']]);
t('parseCoachQuestions: a closing remark after a blank line isn\'t glued onto the last question',
  parseCoachQuestions('1. GENRE / TONE — what show?\n\nAnswer any you like.')[0].text, 'what show?');
t('parseCoachQuestions: prose with no numbered questions, or no input, is empty', [parseCoachQuestions('Sure — take me through beat 3.'), parseCoachQuestions(undefined)], [[], []]);

const QS = [{ n: 1, name: 'GENRE / TONE' }, { n: 2, name: 'AUDIENCE RESPONSE' }, { n: 3, name: "THE SCENE'S JOB" }];
t('buildCoachAnswerMessage: only the questions she answered, in question order',
  buildCoachAnswerMessage(QS, { 3: 'to hook the leads', 1: 'The Housemaid' }), '1. GENRE / TONE — The Housemaid\n\n3. THE SCENE\'S JOB — to hook the leads');
t('buildCoachAnswerMessage: blank/whitespace answers are skipped; nothing written is empty (so nothing is sent)',
  [buildCoachAnswerMessage(QS, { 1: '   ', 2: '' }), buildCoachAnswerMessage(QS, {}), buildCoachAnswerMessage([], undefined)], ['', '', '']);

// --- scene number as POSITION: the number beside a slugline ("9 INT. ...") is
// the first analytical read on any sides packet (scene 9 = just past the cold
// open). recomputeScenes() renumbers scenes 1..N for the app's own use, so the
// script's own number is kept separately and shown as a position cue — never
// mistaken for the local scene index.
t('sceneNumFromHeading: reads the number beside a slugline',
  sceneNumFromHeading("9 INT. BLESSED SACRAMENT, NURSE'S HUB-MORNING"), '9');
t('sceneNumFromHeading: keeps a lettered revision scene number intact',
  sceneNumFromHeading('12A INT. HOUSE - DAY'), '12A');
t('sceneNumFromHeading: a slugline with no number, or nothing at all, is empty — not a crash',
  [sceneNumFromHeading('INT. KITCHEN - NIGHT'), sceneNumFromHeading(undefined)], ['', '']);

t('stripSceneNum: drops the leading scene number from a stored heading',
  stripSceneNum("9 INT. BLESSED SACRAMENT, NURSE'S HUB-MORNING"), "INT. BLESSED SACRAMENT, NURSE'S HUB-MORNING");
t('stripSceneNum: handles a lettered number too', stripSceneNum('12A INT. HOUSE - DAY'), 'INT. HOUSE - DAY');
t('stripSceneNum: a heading with no number is untouched, and nothing at all is empty — not a crash',
  [stripSceneNum('INT. KITCHEN - NIGHT'), stripSceneNum(undefined)], ['INT. KITCHEN - NIGHT', '']);

setSL([{ scene: 1, _sceneFirst: true, scriptScene: '9' }, { scene: 1, _sceneFirst: false, scriptScene: '' },
       { scene: 2, _sceneFirst: true, scriptScene: '13' }]);
t('scriptSceneFor: reports the script\'s own scene number as a position cue',
  scriptSceneFor(2), 'script scene 13');
t('scriptSceneFor: still reports it when it differs from the local scene index',
  scriptSceneFor(1), 'script scene 9');

setSL([{ scene: 1, _sceneFirst: true, scriptScene: '1' }, { scene: 2, _sceneFirst: true, scriptScene: '2' },
       { scene: 3, _sceneFirst: true }]);
t('scriptSceneFor: says nothing when the script\'s number just repeats the local one (no noise on a numbered script)',
  [scriptSceneFor(1), scriptSceneFor(2)], ['', '']);
t('scriptSceneFor: a scene with no captured number, or no such scene, is empty — not a crash',
  [scriptSceneFor(3), scriptSceneFor(9)], ['', '']);

// --- BREAKDOWN_READ_PROMPT: the read-the-breakdown pass. At best a breakdown
// is written by a CD's assistant, increasingly by AI; ~80% is "act good"; and a
// breakdown that contradicts itself is a project still in development, which is
// information rather than noise. A prompt edit here silently changes all of that.
t('BREAKDOWN_READ_PROMPT: separates the load-bearing 20% from the "act good" filler',
  /THE 20%/.test(BREAKDOWN_READ_PROMPT) && /ACT GOOD/.test(BREAKDOWN_READ_PROMPT), true);
t('BREAKDOWN_READ_PROMPT: reads a self-contradicting breakdown as a project still in development',
  /CONTRADICTIONS/.test(BREAKDOWN_READ_PROMPT) && /still in development/.test(BREAKDOWN_READ_PROMPT), true);
t('BREAKDOWN_READ_PROMPT: asks for the one line worth trusting, and refuses to read a non-breakdown',
  /THE ONE LINE TO TRUST/.test(BREAKDOWN_READ_PROMPT) && /not a breakdown at all/.test(BREAKDOWN_READ_PROMPT), true);
t('BREAKDOWN_READ_PROMPT: never invents facts that are not in what she pasted',
  /Never invent facts that are not in what she gave you/.test(BREAKDOWN_READ_PROMPT), true);

// --- the "assume it's not the first time" hack: the less context casting
// gives you, the more you assume history — the sixth ask, not the first.
t('COACH_PROMPT: Q6 assumes the repeated history instead of a first-time ask',
  /it is the sixth/.test(COACH_PROMPT), true);
t('CRAFT_PROMPT: COMING IN carries the same assume-history rule',
  /play the sixth time, not the first/.test(CRAFT_PROMPT), true);

// --- story-first rules: the unhealthy "how", and character-as-behavior.
t('CRAFT_PROMPT: names the unhealthy "how" and answers it with the story, not a technique',
  /unhealthy how/.test(CRAFT_PROMPT) && /do the things on the page/.test(CRAFT_PROMPT), true);
t('CRAFT_PROMPT: the character is the person who does these things, not a description to inhabit',
  /the person who DOES these things/.test(CRAFT_PROMPT), true);

// --- STORY_PROMPT: the story-level pass over a whole sides packet. It runs
// BEFORE any scene work, so a drift here mis-orients the entire packet.
t('STORY_PROMPT: the controlling idea names the plot engine, not only the theme',
  /PLOT ENGINE/.test(STORY_PROMPT) && /the concrete operational problem this episode turns on/.test(STORY_PROMPT), true);
t('STORY_PROMPT: the plot engine is flagged as the most load-bearing read on the page',
  /most load-bearing thing on this page/.test(STORY_PROMPT), true);
t('STORY_PROMPT: given circumstances carries the genre contract and one comp, so scene work inherits it',
  /THE GENRE CONTRACT in one sentence/.test(STORY_PROMPT) && /one comp title to study it against/.test(STORY_PROMPT), true);
t('STORY_PROMPT: the value-charge map is labelled by script scene number, so it reads in episode order',
  /script scene number from the packet scene index/.test(STORY_PROMPT) && /"script scene 9 — /.test(STORY_PROMPT), true);
t('STORY_PROMPT: stays at story altitude — per-beat work belongs to the scene tool',
  /Stay at story altitude/.test(STORY_PROMPT), true);
// --- STORY_PROMPT follow-ups: this is where the whole-packet thread used to go
// soft. It ran the section format on every turn and ratified reads the sides
// never contained; nothing in the prompt obliged it to disagree.
t('STORY_PROMPT: checks her read against the sides instead of ratifying it',
  /HER READ IS THE THING YOU TEST/.test(STORY_PROMPT) && /not in these sides/i.test(STORY_PROMPT), true);
t('STORY_PROMPT: names a contradiction between two of her own messages',
  /SHE CONTRADICTS HERSELF/.test(STORY_PROMPT) && /Dropping a claim is not the same as withdrawing it/.test(STORY_PROMPT), true);
t('STORY_PROMPT: "is anything wrong" must be answered with the weakest link, never with agreement',
  /WHEN SHE ASKS ANY VERSION OF "IS ANYTHING WRONG"/.test(STORY_PROMPT) && /is not an answer/.test(STORY_PROMPT), true);
t('STORY_PROMPT: follow-ups are prose, not a rerun of the six sections',
  /AFTER THE FIRST REPLY IT IS A CONVERSATION/.test(STORY_PROMPT) && /no re-running the six sections/.test(STORY_PROMPT), true);
t('STORY_PROMPT: bans the sycophancy phrases the coach actually produced',
  /I appreciate your feedback/.test(STORY_PROMPT) && /you're on the right track/.test(STORY_PROMPT), true);

// --- COACH_PACK: the app's grounds to disagree. Lose these and it goes back to
// agreeing with everything, which is what the HATCH thread exposed.
t('COACH_PACK: carries the three recurring misses (other person not real, hedging, losing the fun)',
  /Rachel is a complete non-entity/.test(COACH_PACK) && /HEDGING, WHICH READS ON CAMERA/.test(COACH_PACK) && /LOSING THE FUN/.test(COACH_PACK), true);
t('COACH_PACK: forbids hyper-fixating on the weaknesses it names',
  /hyper-fixate/.test(COACH_PACK) && /never more than one per reply/.test(COACH_PACK), true);
t('COACH_PACK: keeps the decision with her, not the model',
  /SHE CHOOSES, NOT YOU/.test(COACH_PACK) && /blending in with this take/.test(COACH_PACK), true);
t('COACH_PACK: carries the register ceiling and the close-up size rule',
  /YOU CAN ACT TOO GOOD FOR IT/.test(COACH_PACK) && /PLAY FOR THE CLOSE-UP/.test(COACH_PACK), true);
t('COACH_PACK: the genre is a rule, not a setting, and the discomfort is welcomed',
  /THE GENRE IS A RULE, NOT A SETTING/.test(COACH_PACK) && /every scene in a body horror feels deeply uncomfortable/.test(COACH_PACK) && /more welcome than in a regular movie/.test(COACH_PACK), true);
t('COACH_PACK: every genre point ends with a comparable to study',
  /GO WATCH THE COMPARABLES/.test(COACH_PACK) && /does my performance fit that genre/.test(COACH_PACK) && /match the aesthetic/.test(COACH_PACK), true);
t('COACH_PACK: rides in front of every script-work prompt via withPack',
  /withPack\(coach \? COACH_PROMPT/.test(src) && /withPack\(CRAFT_PROMPT\)/.test(src) && /withPack\(GUTCHECK_PROMPT\)/.test(src), true);

// --- Rehearsal scroll vs the verdict panel (2026-11-29). #cmp is position:fixed,
// so with only #rlines' 100px dock margin reserved, the last lines of a scene sat
// unreachable behind it (measured: 218px of text under a 301px panel). The panel
// must reserve its own height and park above the real dock height.
t('rehearsal: the verdict panel reserves scroll space instead of covering the last lines',
  /function syncCmpSpace\(/.test(src) && /rl\.style\.marginBottom=Math\.max/.test(src) && /cmp\.style\.bottom=\(dockH\+10\)/.test(src), true);
t('rehearsal: the panel is capped to the viewport so its buttons can always be reached',
  /#cmp\{[^}]*max-height:calc\(100dvh - 150px\)[^}]*overflow:auto/.test(src), true);
t('rehearsal: every dismissal of the verdict goes through hideCmp, never a bare class removal',
  (src.match(/document\.getElementById\('cmp'\)\.classList\.remove\('show'\)/g) || []).length === 0
  && (src.match(/hideCmp\(\)/g) || []).length >= 6, true);

// --- hasScriptQuote(): the quote gate. A read that cites no lines must not pass.
const HATCH="ZOE You know what's funny? You kept telling me you were applying for all these random jobs. And now suddenly you're going for the postdoc.";
t('hasScriptQuote: a 3+ word quote from the sides counts',
  hasScriptQuote('You "kept telling me you were applying" to everyone.', HATCH), true);
t('hasScriptQuote: a quoted line that is not in the sides does not count',
  hasScriptQuote('She says "I never wanted this job at all".', HATCH), false);
t('hasScriptQuote: no quotes at all fails',
  hasScriptQuote('The scene is about ambition and betrayal.', HATCH), false);
t('hasScriptQuote: a two-word quote is not evidence',
  hasScriptQuote('She says "random jobs" and leaves.', HATCH), false);
t('hasScriptQuote: curly quotes and curly apostrophes still count',
  hasScriptQuote('“now suddenly you’re going for” — that is the accusation.', HATCH), true);
t('hasScriptQuote: an empty script has nothing to check, so it passes',
  hasScriptQuote('anything', ''), true);
t('hasScriptQuote: a line lifted without quote marks still counts (no false gate retry)',
  hasScriptQuote('She cornered her: you kept telling me you were applying for all these random jobs.', HATCH), true);
t('QUOTE_GATE_RETRY: demands cited lines, not a rewrite of the judgement',
  /citing at least two of her actual lines/.test(QUOTE_GATE_RETRY), true);

// --- PRE-TAKE GATE: the nine cards Doug checks before a tape. The gate is only
// honest if the SAME list drives the fields, the model's answer block, and the
// blank check — so every assertion below is really about that one source.
t('PREP_FIELDS: nine cards, no duplicates', [PREP_FIELDS.length, new Set(PREP_FIELDS.map(f=>f.k)).size], [9, 9]);
t('PREP_FIELDS: every card has a key, a question and a hint', PREP_FIELDS.filter(f=>f.k&&f.q&&f.h).length, 9);
t('PREP_FIELDS: carries the three that Doug repeats (want, opinion, what is different today)',
  PREP_FIELDS.filter(f=>['want','opinion','different'].includes(f.k)).length, 3);
t('PREP_FIELDS: the want is pointed at the partner, not at the actor',
  /pointed at the partner/.test(PREP_FIELDS.find(f=>f.k==='want').h), true);
t('prepGaps: an empty checklist leaves all nine blank', prepGaps({}).length, 9);
t('prepGaps: whitespace is not an answer', prepGaps({verb:'   ',want:'\n'}).length, 9);
t('prepGaps: answered cards drop out, and it names the ones left',
  prepGaps({verb:'to corner her'}).length, 8);
t('prepGaps: a fully answered card set has no gaps',
  prepGaps(Object.fromEntries(PREP_FIELDS.map(f=>[f.k,'x']))).length, 0);
t('adminGaps: all four logistics items start unticked', adminGaps({}).length, 4);
t('adminGaps: ticked items drop out', adminGaps({admin:{slate:true,file:true}}).length, 2);
t('PREP_FIELDS: renders the fields, saves them, and gates on the same list',
  src.split('PREP_FIELDS.forEach').length-1>=3 && /prepGaps\(cl\)/.test(src), true);
t('GUTCHECK_PROMPT: is a gate now, not a three-question gut check',
  /last gate before an actor tapes/.test(GUTCHECK_PROMPT) && /THE NINE CARDS/.test(GUTCHECK_PROMPT), true);
t('GUTCHECK_PROMPT: refuses to invent a blank answer',
  /do not invent her answer/.test(GUTCHECK_PROMPT), true);
t('GUTCHECK_PROMPT: ends in a machine-readable verdict',
  /READY: yes or no/.test(GUTCHECK_PROMPT) && /FIX FIRST:/.test(GUTCHECK_PROMPT), true);

// --- prepDigest(): the handoff to her coach. Her words, joined into sentences — no
// model call, because a rewrite is exactly what softens the specific phrasing out.
const DIG={verb:'to corner her about the postdoc',want:'to make her admit she took it',
  opinion:'a coward who hides behind her thesis',different:'this time I have it in writing',
  position:'top of act two, needs to hook',
  turn:'I stop being the generous one, and it costs me my cover',direction:'escalate',
  image:'she is already halfway out the door',watchable:'someone being kind to the thing that will eat her',
  unsure:'I cannot tell if she is hurt or has already decided to punish her'};
t('prepDigest: keeps her phrasing verbatim, not paraphrased',
  prepDigest(DIG,'').includes('a coward who hides behind her thesis') && prepDigest(DIG,'').includes('someone being kind to the thing that will eat her'), true);
t('prepDigest: reads as a sentence, and a "to ..." verb does not break the grammar',
  /^What I'm doing: corner her about the postdoc\./.test(prepDigest(DIG,'')), true);
t('prepDigest: carries the line she is least sure of (the one that earns a correction)',
  /The one I'm least sure of: I cannot tell if she is hurt/.test(prepDigest(DIG,'')), true);
t('prepDigest: adds no trailing full stop twice', /thesis\./.test(prepDigest({opinion:'a coward who hides behind her thesis.'},'')), true);
t('prepDigest: says what is still blank, so she is not sending a half-read',
  /Still blank:/.test(prepDigest({verb:'to corner her'},'')), true);
t('prepDigest: a full set has no blank note', /Still blank:/.test(prepDigest(DIG,'')), false);
t('prepDigest: an empty checklist says so instead of emitting punctuation',
  prepDigest({},''), 'Nothing answered yet.\n\n(Still blank: '+PREP_FIELDS.map(f=>f.q).join('; ')+')');
t('prepDigest: the header goes first when given', prepDigest(DIG,'HATCH — ZOE').split('\n')[0], 'HATCH — ZOE');

// --- COACH_PROMPT Q1: the register the buyer sits in. Genre/ceiling alone
// misses it; acting too good for a broadcast network is a real failure mode.
t('COACH_PROMPT: Q1 pins the buyer\'s register (broadcast vs cable vs streaming)',
  /REGISTER the buyer sits in/.test(COACH_PROMPT) && /too good for it/.test(COACH_PROMPT), true);

// --- groupBlocks(): what counts as ONE take in rehearsal ---
// The parser merges same-character dialogue with nothing between it, so two
// speeches of hers are always separated by stage direction/action held in the
// previous line's `after` or the next line's `before`. Those are context on
// screen, never scored.
const blk=(id,char,text,extra={})=>({id,char,text,before:'',after:'',direction:'',scene:1,sceneStart:false,isMine:false,cut:false,...extra});
const POSY_LINES=[
  blk(0,'BOUNCER','Name?'),
  blk(1,'POSY',"Well, I am, so I don't.",{isMine:true}),
  blk(2,'POSY',"I hate your hair. Are you sure you're checking the right list?",{isMine:true,before:'(looking her up and down)',direction:'to the bouncer'}),
  blk(3,'BOUNCER','Hair?'),
  blk(4,'POSY',"Yes. Hair.",{isMine:true}),
];
const posyAll=POSY_LINES.filter(l=>!l.cut), posyMine=posyAll.filter(l=>l.isMine);
t('groupBlocks: two of her speeches with only a stage direction between them are ONE take',
  groupBlocks(posyAll,posyMine,true).map(b=>b.map(l=>l.id)), [[1,2],[4]]);
t('groupBlocks: a partner\'s line between two of hers breaks the block',
  groupBlocks(posyAll,posyMine,true)[1].map(l=>l.id), [4]);
t('groupBlocks: blocks off gives one take per line, exactly the old behaviour',
  groupBlocks(posyAll,posyMine,false).map(b=>b.map(l=>l.id)), [[1],[2],[4]]);

const SPLICED=[blk(0,'POSY','A.',{isMine:true}),blk(1,'BOUNCER','B.',{cut:true}),blk(2,'POSY','C.',{isMine:true})];
const splicedAll=SPLICED.filter(l=>!l.cut);
t('groupBlocks: a CUT partner line between hers does not break the block — it is not in the run',
  groupBlocks(splicedAll,splicedAll.filter(l=>l.isMine),true).map(b=>b.map(l=>l.id)), [[0,2]]);

const NEW_SCENE=[blk(0,'POSY','A.',{isMine:true}),blk(1,'POSY','B.',{isMine:true,sceneStart:true})];
t('groupBlocks: a scene start between her lines breaks the block',
  groupBlocks(NEW_SCENE,NEW_SCENE,true).map(b=>b.map(l=>l.id)), [[0],[1]]);

const OTHER_SCENE=[blk(0,'POSY','A.',{isMine:true,scene:1}),blk(1,'POSY','B.',{isMine:true,scene:2,sceneStart:true})];
t('groupBlocks: lines in different scenes never merge',
  groupBlocks(OTHER_SCENE,OTHER_SCENE,true).map(b=>b.map(l=>l.id)), [[0],[1]]);

t('blockText: joins only her spoken words — the parenthetical between them is not in the take',
  blockText([POSY_LINES[1],POSY_LINES[2]]),
  "Well, I am, so I don't. I hate your hair. Are you sure you're checking the right list?");
t('blockText: a single-line block is just that line', blockText([POSY_LINES[4]]), 'Yes. Hair.');
t('blockText: an empty block is empty, not undefined', blockText([]), '');

// ===== COST METER + PARSE CACHE (Tier 1) =====
// Every number below is what the app charges against her key, so these pin the
// arithmetic to the providers' published rates rather than to a guess.
const usd6 = n => (+n.toFixed(6)).toString();
t('hashStr: same text hashes the same', hashStr('INT. LAB - DAY'), hashStr('INT. LAB - DAY'));
t('hashStr: one changed character changes the key', hashStr('INT. LAB - DAY') === hashStr('INT. LAB - NIGHT'), false);
t('hashStr: empty text still keys', hashStr(''), hashStr(''));
t('hashStr: a blank page and a whitespace page are different keys', hashStr(' ') === hashStr(''), false);

t('costOfCall: gpt-4o 1k in / 500 out = $0.0075', usd6(costOfCall('gpt-4o',1000,500,0)), '0.0075');
t('costOfCall: cached input bills at the cache-read rate, not full', usd6(costOfCall('gpt-4o',1000,0,1000)), '0.00125');
t('costOfCall: cached tokens are a subset of input, never an addition', usd6(costOfCall('gpt-4o',2000,0,1000)), '0.00375');
t('costOfCall: cached > prompt is clamped, not negative input', usd6(costOfCall('gpt-4o',1000,0,5000)), '0.00125');
t('costOfCall: gpt-4o-mini 1k in / 500 out = $0.00045', usd6(costOfCall('gpt-4o-mini',1000,500,0)), '0.00045');
t('costOfCall: an unpriced model costs 0 instead of NaN', costOfCall('some-future-model',1000,500,0), 0);
t('costOfCall: junk token counts are treated as 0, not NaN', costOfCall('gpt-4o',undefined,null,'x'), 0);

t('usageCost: OpenAI envelope (with cached detail)',
  usd6(usageCost('gpt-4o',{prompt_tokens:1000,completion_tokens:500,prompt_tokens_details:{cached_tokens:400}}).usd),
  '0.007');
t('usageCost: Gemini envelope',
  usd6(usageCost('gemini-3.6-flash',{promptTokenCount:1000,candidatesTokenCount:200}).usd),
  '0.003');
t('usageCost: empty envelope is free, not NaN',
  usd6(usageCost('gpt-4o',{}).usd), '0');

t('fmtUsd: zero', fmtUsd(0), '$0.00');
t('fmtUsd: sub-penny shows as cents so it is not read as free', fmtUsd(0.0042), '0.42¢');
t('fmtUsd: pennies', fmtUsd(0.009), '0.90¢');
t('fmtUsd: dollars keep 3dp under $1', fmtUsd(0.1573), '$0.157');
t('fmtUsd: over a dollar rounds to cents', fmtUsd(1.5), '$1.50');
t('fmtUsd: junk is $0.00', fmtUsd(null), '$0.00');

t('ocrEstimateCents: an 8-page scan is under half a cent, not 8¢', ocrEstimateCents(8), 0.44);
t('ocrEstimateCents: one page never reads as 0.05¢', ocrEstimateCents(1), 0.1);
t('ocrEstimateCents: nothing to OCR = 0', ocrEstimateCents(0), 0);

const foldTarget={calls:2,inTok:11000,outTok:900,cachedTok:2000,usd:0.0305};
t('costAdd: folding a running total into a script total keeps the token counts',
  (costAdd(foldTarget,{calls:1,inTok:6200,outTok:180,cachedTok:0,usd:0.001038})).inTok, 17200);
t('costAdd: folding a single call into a total uses the same fields',
  (costAdd({calls:1,inTok:0,outTok:0,cachedTok:0,usd:0},{prompt:1000,out:500,cached:0,usd:0.0075})).outTok, 500);
t('costAdd: a folded total never writes null or NaN',
  JSON.stringify(Object.values(costAdd({}, {calls:1,inTok:6200,outTok:180,cachedTok:0,usd:0.001})).map(v=>Number.isFinite(v))),
  '[true,true,true,true,true]');

t('workAfterSceneWorkReset: her typing survives, the model output does not',
  workAfterSceneWorkReset({messages:[{role:'user',content:'x'}],coach:{messages:[]},_revised:true,
    checklist:{verb:'corner her'},pretake:{who:'Zoe'},draft:{brk:'b',inst:'i'}}),
  {pretake:{who:'Zoe'},checklist:{verb:'corner her'},draft:{brk:'b',inst:'i'}});
t('workAfterSceneWorkReset: a thread that is pure model output is dropped entirely',
  workAfterSceneWorkReset({messages:[{role:'user',content:'x'}],coach:{messages:[]},_revised:true}), null);
t('workAfterSceneWorkReset: no entry, no kept entry', workAfterSceneWorkReset(null), null);
t('workAfterSceneWorkReset: false-y fields are not invented into the kept entry',
  workAfterSceneWorkReset({messages:[],checklist:{},pretake:null,draft:''}), null);

t('model profile: the shipped dial is smart (full model on reads she acts on)',
  MODEL_PROFILE_DEFAULT, 'smart');
t('cheapFlagForProfile: cheap writes the mini flag', cheapFlagForProfile('cheap'), '1');
t('cheapFlagForProfile: smart clears it', cheapFlagForProfile('smart'), '0');
t('cheapFlagForProfile: an unknown profile is smart, never silently cheap',
  cheapFlagForProfile('chape'), '0');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);