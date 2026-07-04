import React from "react";
import * as ReactDOMClient from "react-dom/client";
import fs from "fs";
import { JSDOM } from "jsdom";
import * as Babel from "@babel/standalone";

const html = fs.readFileSync("../index.html", "utf8");
const m = html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/);
if (!m) throw new Error("no babel script found");
let code = m[1];

const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="root"></div></body></html>`, {
  pretendToBeVisual: true,
  url: "https://keygarden.local/",
});
const { window } = dom;
global.window = window;
global.document = window.document;
global.localStorage = window.localStorage;

// React 18 globals
global.React = React;
global.ReactDOM = ReactDOMClient;
window.React = React;
window.ReactDOM = ReactDOMClient;

// Web Audio mock
const node = () => ({ connect: (d) => d || node(), start() {}, stop() {},
  gain: { value: 0, linearRampToValueAtTime() {}, setValueAtTime() {} },
  frequency: { value: 0 }, type: "" });
class AC {
  constructor() { this.sampleRate = 44100; this.currentTime = 0; this.state = "running"; this.destination = node(); }
  createGain() { return node(); }
  createOscillator() { return node(); }
  createBiquadFilter() { return node(); }
  createBufferSource() { const n = node(); n.buffer = null; return n; }
  createBuffer() { return { copyToChannel() {} }; }
  resume() {}
}
window.AudioContext = AC;

const results = [];
const ok = (n, c) => results.push([c ? "PASS" : "FAIL", n]);

// transpile + run
const out = Babel.transform(code, { presets: ["react"] }).code;
try {
  // eslint-disable-next-line no-new-func
  new Function("React", "ReactDOM", "window", "document", "performance", "navigator", out)(
    global.React, global.ReactDOM, window, window.document, window.performance, window.navigator
  );
  ok("mounts without throwing", true);
} catch (e) {
  ok("mounts without throwing", false);
  console.error("MOUNT ERROR:", e.message);
}

const root = window.document.getElementById("root");
const txt = () => root.textContent;
const $ = (sel) => [...root.querySelectorAll(sel)];

await new Promise((r) => setTimeout(r, 50));

// 0a. First-run Welcome splash appears OVER the picker (the orientation screen)
ok("Welcome splash shows on first run", !!root.querySelector(".kf-welcome"));
ok("Welcome lists multiple features", root.querySelectorAll(".kf-feat").length >= 6);
ok("Welcome mentions field templates", /Pick your field/.test(root.textContent));
ok("Welcome mentions the garden", /biodiversity garden|biodiversity/i.test(root.textContent));
// Dismiss the welcome to access the picker beneath it
const skipBtn = [...root.querySelectorAll(".kf-welcome-x")].pop();
if (skipBtn) skipBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 30));

// 0b. Now the field picker is visible
ok("first run shows field picker", /Pick your field/.test(root.textContent));
ok("picker offers Healthcare template", !![...root.querySelectorAll("button")].find(b => /Healthcare/.test(b.textContent)));
const pickField = (label) => {
  const b = [...root.querySelectorAll(".kf-pickbtn")].find(x => x.textContent.includes(label));
  if (b) b.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  return !!b;
};
ok("picked a field", pickField("Data & Analytics"));
await new Promise((r) => setTimeout(r, 40));

// 1. initial screen — desktop shell (top bar + progress rail + work area) with the empty-state in the rail
ok("desktop shell: top bar, rail, and work area render", !!$(".kf-topbar")[0] && !!$(".kf-rail")[0] && !!$(".kf-work")[0]);
ok("rail shows the empty-state until there are keystrokes", /No keystrokes yet/.test(txt()));

// helper to click a nav button by label
const clickBtn = (label) => {
  const b = $("button").find((x) => x.textContent.trim() === label);
  if (!b) return false;
  b.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  return true;
};
const key = (k) => window.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true }));

// 2. enter Drill — warmup should start on the EASIEST key, not random
ok("Drill button exists", clickBtn("Drill keys"));
await new Promise((r) => setTimeout(r, 30));
const big = $(".kf-bigkey")[0];
ok("Drill renders a target key", !!big && big.textContent.length === 1);
const firstTarget = big ? big.textContent : null;
ok("curriculum opens on the easiest key (=)", firstTarget === "=");
ok("learning-progression label shown", /Building up|All keys in play/.test(txt()));

// 2b. the placement description sits above the symbol (big), with the calming lead line
ok("drill shows a 'where' description above the key", !!$(".kf-place-where")[0] && $(".kf-place-where")[0].textContent.length > 0);
ok("drill shows the keyboard diagram", !!$(".kf-kbd-wrap")[0]);

// 3. drive a wrong key, expect a coaching hint (and miss the same key a few times to seed the report)
try { key("a"); key("a"); key("a"); } catch (e) { console.error("KEYDOWN ERROR:", e.message); }
await new Promise((r) => setTimeout(r, 30));
ok("wrong key shows a hint", !!$(".kf-hint")[0]);
ok("typed-slots show what you pressed", $(".kf-slot").length >= 1 && (($(".kf-slot")[0] || {}).textContent || "") === "a");

// 4. Snippet — type through a pair-heavy line; closers must auto-fill
ok("Snippet button exists", clickBtn("Type code"));
await new Promise((r) => setTimeout(r, 30));
clickBtn("Python"); // every Python line has brackets/quotes
await new Promise((r) => setTimeout(r, 40));
// Switch to Lines level so the snippet always contains closers (, [ etc.)
const linesBtn = $("button").find(b => b.textContent === "Lines");
if (linesBtn) { linesBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 40)); }
const snipText = $(".kf-snip")[0]?.textContent || "";
ok("Snippet renders a non-empty line", snipText.trim().length > 0);

let typedCloser = false, sawCelebrate = false, steps = 0;
const closers = new Set([")", "]", "}"]);
while (steps < 60) {
  const cur = $(".kf-snip .cur")[0];
  if (!cur) break; // line finished
  const ch = cur.textContent === "\u00A0" ? " " : cur.textContent;
  if (closers.has(ch)) typedCloser = true; // should NEVER be asked to type a closer
  key(ch);
  await new Promise((r) => setTimeout(r, 8));
  if ($(".kf-celebrate")[0]) sawCelebrate = true;
  steps++;
}
ok("no auto-fill — the user types the closers themselves", typedCloser && !$(".kf-snip .auto")[0]);
ok("clean line triggers celebration", sawCelebrate);

// 4b. "Try another" shuffle — previews a different line in the same track without finishing/track-hopping
const shuffleBtn = $("button").find(b => b.textContent.includes("Try another"));
ok("'Try another' shuffle button exists in Snippet mode", !!shuffleBtn);
const beforeShuffle = $(".kf-snip")[0]?.textContent || "";
let shuffled = false;
for (let i = 0; i < 15; i++) {
  shuffleBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 15));
  if (($(".kf-snip")[0]?.textContent || "") !== beforeShuffle) { shuffled = true; break; }
}
ok("clicking 'Try another' loads a different line (not stuck on the same one)", shuffled);

// 5. settings: gear opens panel; enable breathing to reveal the sensitivity slider
const gear = $("button").find((b) => b.textContent.trim() === "⚙");
ok("settings gear exists", !!gear);
gear && gear.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 20));
// breathing is OFF by default — toggle it on so the slider becomes visible
const breathCb = $('input[type="checkbox"]').find((c) => {
  const lbl = c.closest && c.closest("label");
  return lbl && lbl.textContent.includes("Breathing");
});
if (breathCb && !breathCb.checked) {
  breathCb.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 20));
}
const slider = $('input[type="range"]')[0];
ok("sensitivity slider renders when breathing enabled", !!slider);
ok("slider defaults to calm range", slider && Math.abs(parseFloat(slider.value) - 0.4) < 0.001);

// 6. less twitchy: at min sensitivity, clean typing must NOT trip the relax overlay
clickBtn("Type code");
await new Promise((r) => setTimeout(r, 20));
if (slider) {
  slider.value = "0";
  slider.dispatchEvent(new window.Event("input", { bubbles: true }));
  slider.dispatchEvent(new window.Event("change", { bubbles: true }));
}
await new Promise((r) => setTimeout(r, 20));
let relaxFired = false;
for (let i = 0; i < 16; i++) {
  let cur = $(".kf-snip .cur")[0];
  if (!cur) { clickBtn("Type code"); await new Promise((r)=>setTimeout(r,15)); cur = $(".kf-snip .cur")[0]; }
  if (!cur) continue;
  const ch = cur.textContent === "\u00A0" ? " " : cur.textContent;
  key(ch);
  await new Promise((r) => setTimeout(r, 6));
  if ($(".kf-relax")[0]) relaxFired = true;
}
ok("clean typing at low sensitivity does NOT nag", !relaxFired);

// 7. persistence: stats + sens written to localStorage, restored on remount
const totalAttempts = (saved) => {
  const s = saved.templates && saved.templates.data && saved.templates.data.stats;
  return s ? Object.values(s).reduce((acc, x) => acc + (x.attempts || 0), 0) : 0;
};
let persistOk = false, sensPersist = false, fieldPersist = false;
try {
  const saved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
  persistOk = totalAttempts(saved) > 0;
  sensPersist = typeof saved.sens === "number";
  fieldPersist = saved.template === "data";
} catch (e) {}
await new Promise((r) => setTimeout(r, 450)); // let debounced save flush
try {
  const saved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
  persistOk = totalAttempts(saved) > 0;
  sensPersist = typeof saved.sens === "number";
  fieldPersist = saved.template === "data";
} catch (e) {}
ok("progress persists to localStorage (per-field)", persistOk);
ok("sensitivity persists to localStorage", sensPersist);
ok("chosen field persists to localStorage", fieldPersist);

// remount a fresh app instance against the same storage → should rehydrate
const root2 = window.document.createElement("div");
window.document.body.appendChild(root2);
let rehydrated = false;
try {
  const saved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
  rehydrated = totalAttempts(saved) > 0;
} catch (e) {}
ok("saved state available for rehydration", rehydrated);

// 8. Sketch layer: the live drawing panel renders in the work area (below the typing card)
clickBtn("Type code");
await new Promise((r) => setTimeout(r, 30));
ok("live sketch sits next to the typing surface", !!$(".kf-work .kf-sketch-row.inline")[0]);
// On-screen keyboard also renders in Type code mode (matches Drill)
ok("on-screen keyboard renders in Type code mode", !!$(".kf-work .kf-kbd")[0] && $(".kf-work .kf-key").length > 20);
ok("Type code keyboard highlights a target key", !!$(".kf-work .kf-key.target")[0]);
clickBtn("Drill keys");
await new Promise((r) => setTimeout(r, 30));
ok("live sketch sits next to the keyboard on Drill", !!$(".kf-work .kf-kbdrow .kf-sketch-row")[0]);

// 9. a clean line added a stroke, persisted into keygarden.v1.sketch; a returning streak is tracked
let sketchPersist = false, sketchGrew = false, streakTracked = false;
try {
  const saved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
  sketchPersist = !!saved.sketch && typeof saved.sketch === "object";
  sketchGrew = sketchPersist && (((saved.sketch.strokes | 0) > 0) || (Array.isArray(saved.sketch.finished) && saved.sketch.finished.length > 0));
  streakTracked = !!saved.streak && (saved.streak.sessions | 0) >= 1 && (saved.streak.streak | 0) >= 1;
} catch (e) {}
ok("sketch state persists to keygarden.v1", sketchPersist);
ok("a clean line advances the sketch (a stroke is saved)", sketchGrew);
ok("returning streak/session is tracked", streakTracked);

// 9b. the always-visible progress rail greets you with the return-streak banner
ok("rail shows the return-streak banner", !!$(".kf-streak")[0]);

// 9c. rail cards are collapsible; the most-missed one opens by default
ok("rail uses collapsible cards", $(".kf-coll").length >= 1);
const openBefore = $(".kf-coll.open").length;
ok("most-missed card is open by default", openBefore >= 1);
const firstHead = $(".kf-coll .kf-coll-head")[0];
firstHead && firstHead.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 30));
const openAfter = $(".kf-coll.open").length;
ok("clicking a card header toggles its open state", openAfter !== openBefore);
firstHead && firstHead.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); // reopen for next checks
await new Promise((r) => setTimeout(r, 30));

// 9d. finishing a drawing offers Save / Delete; Save adds it to the collection
clickBtn("Type code");
await new Promise((r) => setTimeout(r, 40));
for (let ln = 0; ln < 45 && !$(".kf-save")[0] && !$(".kf-relax")[0]; ln++) {
  for (let g = 0; g < 60; g++) {
    const cur = $(".kf-snip .cur")[0];
    if (!cur || $(".kf-relax")[0]) break;
    key(cur.textContent === " " ? " " : cur.textContent);
    await new Promise((r) => setTimeout(r, 5));
  }
  await new Promise((r) => setTimeout(r, 70));
  if ($(".kf-save")[0] || $(".kf-relax")[0]) break;
  await new Promise((r) => setTimeout(r, 430)); // wait for the next line to load
}
ok("a finished drawing pops a breathing break", !!$(".kf-relax")[0]);
if ($(".kf-relax")[0]) $(".kf-relax")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true })); // dismiss breathing → reveal save/delete
await new Promise((r) => setTimeout(r, 80));
ok("finished drawing then offers Save / Delete", !!$(".kf-save")[0]);
$(".kf-save")[0] && $(".kf-save")[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 60));
let collected = false;
try { const sk = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}").sketch; collected = sk && Array.isArray(sk.finished) && sk.finished.length >= 1 && sk.pending == null; } catch (e) {}
ok("Save adds the finished sketch to the collection", collected);

// 9e. the welcome screen lists features and toggles from the nav (re-opens via ?)
const helpBtn = $("button").find((b) => b.textContent.trim() === "?");
const welcomeWasClosed = !$(".kf-welcome")[0];
// Open it via the ? button
helpBtn && helpBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 20));
ok("welcome screen lists the features", !!$(".kf-welcome")[0] && $(".kf-feat").length >= 6);
// Toggle it closed
helpBtn && helpBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 20));
ok("welcome toggles from the nav", !!helpBtn && welcomeWasClosed && !$(".kf-welcome")[0]);

// 9f. defaults: sound starts OFF; the breathing-break toggle is in settings
let soundOff = false;
try { soundOff = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}").muted === true; } catch (e) {}
ok("sound is off by default", soundOff);
if (!$(".kf-toggle")[0]) { const g = $("button").find((b) => b.textContent.trim() === "⚙"); g && g.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 20)); }
ok("breathing-break on/off toggle exists in settings", !!$(".kf-toggle input")[0]);

// 9g. the rail reports the most-missed keys, and "Drill just these" starts a focused drill
// Ensure the most-missed card is open so we can read its rows
const missedHead = $(".kf-coll .kf-coll-head").find((b) => /most-missed/i.test(b.textContent));
if (missedHead && !$(".kf-coll.open .kf-missed-row")[0]) { missedHead.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 30)); }
ok("rail reports most-missed keys", !!$(".kf-missed-row")[0]);
const drillThese = $(".kf-drillthese")[0];
ok("a 'Drill just these' button is offered", !!drillThese);
drillThese && drillThese.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 40));
ok("focused drill shows the focus bar (just the missed keys)", !!$(".kf-focusbar")[0]);
ok("focused drill still shows the placement description", !!$(".kf-place-where")[0]);
// clear focus back to the full drill
const allBtn = $(".kf-linkbtn").find((b) => /drill all/i.test(b.textContent));
allBtn && allBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise((r) => setTimeout(r, 30));
ok("'drill all keys' clears the focus", !$(".kf-focusbar")[0]);

// 10. Garden: nav button, view renders, state persists, growth tied to milestones
ok("Garden nav button exists", !!$("button").find(b=>/Garden/.test(b.textContent)));
clickBtn("Garden");
await new Promise(r=>setTimeout(r,40));
ok("Garden view renders", /Your garden|bare soil/.test(txt()));
await new Promise(r=>setTimeout(r,250));
let gardenPersists=false, gardenGrew=false;
try{
  const s=JSON.parse(window.localStorage.getItem("keygarden.v1")||"{}");
  gardenPersists=!!s.garden&&typeof s.garden.growth==="number";
  gardenGrew=gardenPersists&&(s.garden.growth||0)>=1; // at least one clean line was typed above
}catch(e){}
ok("garden state persists in keygarden.v1", gardenPersists);
ok("garden.growth increments on clean-line milestone", gardenGrew);

// 11. typing with audio muted must never throw
let mutedNoThrow = true;
try {
  const muteBtn = $("button").find((b) => b.textContent.trim() === "♪");
  muteBtn && muteBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise((r) => setTimeout(r, 10));
  clickBtn("Drill keys");
  await new Promise((r) => setTimeout(r, 20));
  key("="); key("a");
  await new Promise((r) => setTimeout(r, 15));
  clickBtn("Type code");
  await new Promise((r) => setTimeout(r, 20));
  const cur = $(".kf-snip .cur")[0];
  if (cur) key(cur.textContent === " " ? " " : cur.textContent);
  await new Promise((r) => setTimeout(r, 15));
} catch (e) { mutedNoThrow = false; console.error("MUTED ERROR:", e.message); }
ok("no throw while typing with audio muted", mutedNoThrow && root.textContent.length > 0);

// 11. field pill in topbar re-opens the picker; Cancel returns to current field
const pill = $(".kf-field-pill")[0];
ok("topbar shows a field pill", !!pill);
pill && pill.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise(r => setTimeout(r, 30));
ok("clicking the pill re-opens the field picker", /Switch field/.test(root.textContent));
ok("active field is marked in the picker", !!$(".kf-pickbtn.current")[0]);
const backBtn = $(".kf-picker-back")[0];
ok("picker offers a 'Keep current' cancel button", !!backBtn);
backBtn && backBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise(r => setTimeout(r, 30));
ok("cancel returns to the chosen field's drill", !!$(".kf-bigkey")[0] || !!$(".kf-rail")[0]);

// 12. PROGRESSION LAYER — DOM + localStorage checks
//
// Make sure the settings panel is open (some prior tests toggled it). Idempotent helper.
const openSettings = async () => {
  if ($(".kf-diffgrid")[0]) return; // already open
  const g = $("button").find(b => b.textContent.trim() === "⚙");
  g && g.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 30));
};

// 12a. Tier badge renders in the rail
ok("skill tier badge renders in the rail", !!$(".kf-tier-badge")[0]);
ok("tier badge shows a tier number (T1-T4)", /T[1-4]/.test(($(".kf-tier-num")[0]||{}).textContent || ""));
ok("tier badge shows mastered count", /\d+\/\d+ symbols mastered/.test(($(".kf-tier-badge")[0]||{}).textContent || ""));

// 12b. Settings — difficulty picker (3 presets, Normal default) + auto-advance toggle (default on)
await openSettings();
const diffBtns = $(".kf-diffbtn");
ok("difficulty picker has 3 presets", diffBtns.length === 3);
ok("Fast/Normal/Stone labels render", /Fast Track/.test(root.textContent) && /Set in Stone/.test(root.textContent));
ok("Normal is the default selection", !!$(".kf-diffbtn.on")[0] && /Normal/.test($(".kf-diffbtn.on")[0].textContent));
const autoAdvanceCb = $(".kf-toggle input").find(i => /auto-advance/i.test(i.parentElement?.textContent || ""));
ok("auto-advance toggle exists in settings", !!autoAdvanceCb);
ok("auto-advance defaults on", !!autoAdvanceCb && autoAdvanceCb.checked === true);

// 12c. Switching difficulty persists
const fastBtn = diffBtns.find(b => /Fast Track/.test(b.textContent));
fastBtn && fastBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise(r => setTimeout(r, 60));
let diffPersist = false, autoAdvancePersist = false;
try {
  const s = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
  diffPersist = s.diff === "fast";
  autoAdvancePersist = typeof s.autoAdvance === "boolean";
} catch (e) {}
ok("difficulty preset persists to localStorage", diffPersist);
ok("autoAdvance flag persists to localStorage", autoAdvancePersist);

// 12d–i. The remaining checks need clean remounts with curated localStorage blobs.
// Helper: nuke the root element + create a fresh #root, write the blob, re-execute the
// compiled bundle. This avoids React state crossover between assertions.
function remount(blob){
  // Replace #root with a brand-new element so React's previous tree is gone.
  const old = window.document.getElementById("root");
  if (old) old.remove();
  const fresh = window.document.createElement("div");
  fresh.id = "root";
  window.document.body.appendChild(fresh);
  window.localStorage.setItem("keygarden.v1", JSON.stringify(blob));
  new Function("React","ReactDOM","window","document","performance","navigator", out)(
    global.React, global.ReactDOM, window, window.document, window.performance, window.navigator
  );
}
// Re-bind `root` + `$` for the fresh tree the remount helper creates.
const Q = () => window.document.getElementById("root");
const QS = (sel) => [...Q().querySelectorAll(sel)];

// 12d. Threshold differences — same stats master at Fast, do NOT master at Stone.
// Loose run: 10 attempts, 1 miss (10% err > 4% Stone limit; 10 < 20 Stone-attempts).
const looseLat = [400,420,460,490,500,520,540,560,580,600];
const looseStats = { "=": { attempts: 10, errors: 1, lat: looseLat } };
remount({
  template: "data", diff: "fast", welcomeSeen: true, muted: true, sens: 0, relaxOn: false,
  templates: { data: { stats: looseStats } }
});
await new Promise(r => setTimeout(r, 120));
let fastSaved = {};
try { fastSaved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}"); } catch (e) {}
ok("Fast Track: a moderate run is mastered (templates.data.mastered['='] true)",
   !!(fastSaved.templates && fastSaved.templates.data && fastSaved.templates.data.mastered && fastSaved.templates.data.mastered["="]));

remount({
  template: "data", diff: "stone", welcomeSeen: true, muted: true, sens: 0, relaxOn: false,
  templates: { data: { stats: looseStats } }
});
await new Promise(r => setTimeout(r, 120));
let stoneSaved = {};
try { stoneSaved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}"); } catch (e) {}
const stoneMasteredObj = (stoneSaved.templates && stoneSaved.templates.data && stoneSaved.templates.data.mastered) || {};
ok("Set in Stone: the SAME run is NOT mastered", !stoneMasteredObj["="]);

// 12e. Tier at exactly 40% (Normal) → T2. Build clean stats for 40% of Data's 16 symbols.
const masterShape = { attempts: 12, errors: 0, lat: [400,420,440,460,480,500,520,540,560,580,400,420] };
const dataSyms = ["=",";","[",":","_","\"","(","{","*","<",">","#","%","&","@","|"]; // matches data template order
const needFor40 = Math.ceil(dataSyms.length * 0.40); // 7 of 16 → 43.75%
const stats40 = {};
for (let i = 0; i < needFor40; i++) stats40[dataSyms[i]] = masterShape;
remount({
  template: "data", diff: "normal", autoAdvance: true, level: "Words", welcomeSeen: true,
  muted: true, sens: 0, relaxOn: false,
  templates: { data: { stats: stats40 } }
});
await new Promise(r => setTimeout(r, 150));
const t2Badge = (QS(".kf-tier-num")[0] || {}).textContent || "";
ok(`tier at ${needFor40}/${dataSyms.length} mastered (≥40%) shows T2+ (got "${t2Badge}")`, /T[2-4]/.test(t2Badge));

// 12f. tier.best persisted; remount with no stats and a saved best:3 → badge displays T3 (no scolding).
let bestSaved = {};
try { bestSaved = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}"); } catch (e) {}
ok("tier.current saved at T2+ after crossing", bestSaved.templates && bestSaved.templates.data && bestSaved.templates.data.tier && (bestSaved.templates.data.tier.current||1) >= 2);
remount({
  template: "data", diff: "normal", welcomeSeen: true, muted: true, sens: 0, relaxOn: false,
  templates: { data: { stats: {}, tier: { current: 1, best: 3 } } }
});
await new Promise(r => setTimeout(r, 120));
const bestBadge = (QS(".kf-tier-num")[0] || {}).textContent || "";
ok("tier badge displays best even when current would be lower (no scolding)", /T[3-4]/.test(bestBadge));

// 12g. Auto-advance ON: at T2 with level=Words, level becomes Phrases (or Lines if T3).
remount({
  template: "data", diff: "normal", autoAdvance: true, level: "Words", welcomeSeen: true,
  muted: true, sens: 0, relaxOn: false,
  templates: { data: { stats: stats40 } }
});
await new Promise(r => setTimeout(r, 200));
let advanced = "";
try { advanced = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}").level; } catch (e) {}
ok(`auto-advance moved Words → Phrases/Lines at T2 (got "${advanced}")`,
   advanced === "Phrases" || advanced === "Lines");

// 12h. Auto-advance OFF: the saved level is respected even at T2.
remount({
  template: "data", diff: "normal", autoAdvance: false, level: "Words", welcomeSeen: true,
  muted: true, sens: 0, relaxOn: false,
  templates: { data: { stats: stats40 } }
});
await new Promise(r => setTimeout(r, 200));
let stayed = "";
try { stayed = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}").level; } catch (e) {}
ok("auto-advance off respects the saved level", stayed === "Words");

// 12i. OLD v1 BLOB (no progression fields) — must load with safe defaults, no throw.
let staleLoadOk = true;
try {
  remount({
    template: "data",
    templates: { data: { stats: { "=": { attempts: 5, errors: 0, lat: [400,420,440,460,480] } } } },
    muted: true, sens: 0.4, welcomeSeen: true
  });
  await new Promise(r => setTimeout(r, 120));
  if (!QS(".kf-tier-badge")[0]) staleLoadOk = false;
} catch (e) {
  staleLoadOk = false;
  console.error("STALE LOAD ERROR:", e.message);
}
ok("old v1 blob (no progression fields) loads with safe defaults, no throw", staleLoadOk);

// 12j. Field Journal — daily visitor sightings roll once per calendar day from unlocked habitat pools.
remount({
  template: "data", welcomeSeen: true, muted: true, sens: 0, relaxOn: false,
  garden: { growth: 5, unlocked: ["wf"], lastVisit: null, seen: [], today: [], newToday: [] }
});
await new Promise(r => setTimeout(r, 80));
const gardenBtn12j = QS("button").find(b => /Garden/.test(b.textContent));
gardenBtn12j && gardenBtn12j.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise(r => setTimeout(r, 60));
const blob12j = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
ok("opening the garden on a fresh day rolls today's visitor(s)", Array.isArray(blob12j.garden?.today) && blob12j.garden.today.length >= 1);
ok("a freshly-rolled visitor is recorded as seen (Field Journal progress)", blob12j.garden?.seen?.length >= 1);
ok("today's visitor is announced in the UI", !!QS(".kf-visit-chip")[0]);
ok("a first-time sighting shows a NEW badge", !!QS(".kf-visit-new")[0]);
ok("Field Journal shows a discovered/total count", /\d+\/24 discovered/.test(QS(".kf-coll-sub")[0]?.textContent || ""));

// Same calendar day again (lastVisit already today) must NOT re-roll — it's once per day, not once per visit.
const today12j = blob12j.garden.lastVisit;
remount({
  template: "data", welcomeSeen: true, muted: true, sens: 0, relaxOn: false,
  garden: { growth: 5, unlocked: ["wf"], lastVisit: today12j, today: ["wf-monarch"], newToday: [], seen: ["wf-monarch"] }
});
await new Promise(r => setTimeout(r, 60));
const blob12j2 = JSON.parse(window.localStorage.getItem("keygarden.v1") || "{}");
ok("same-day revisit does not re-roll (today's sighting is stable)", JSON.stringify(blob12j2.garden.today) === JSON.stringify(["wf-monarch"]));

// 12k. Field Journal — all 24 species discovered shows the completion message.
const ALL_VISITOR_IDS = ["wf-monarch","wf-ladybug","wf-hummingbird","water-frog","water-dove","water-heron",
  "bh-masonbee","bh-hoverfly","bh-carpenterbee","bug-ladybeetle","bug-cricket","bug-firefly",
  "berry-waxwing","berry-robin","berry-catbird","oak-chickadee","oak-squirrel","oak-owl",
  "bat-luna","bat-nightjar","bat-littlebrown","cert-hummingbird2","cert-swallowtail","cert-fox"];
remount({
  template: "data", welcomeSeen: true, muted: true, sens: 0, relaxOn: false,
  garden: { growth: 100, unlocked: ["wf","water","bh","bug","berry","oak","bat","cert"],
    lastVisit: today12j, today: ["cert-fox"], newToday: [], seen: ALL_VISITOR_IDS }
});
await new Promise(r => setTimeout(r, 60));
const gardenBtn12k = QS("button").find(b => /Garden/.test(b.textContent));
gardenBtn12k && gardenBtn12k.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
await new Promise(r => setTimeout(r, 60));
ok("Field Journal shows 24/24 discovered when complete", /24\/24 discovered/.test(QS(".kf-coll-sub")[0]?.textContent || ""));
ok("Field Journal shows the Master Naturalist completion message", /Master Naturalist/.test(QS("main")[0]?.textContent || ""));

console.log("FIRST DRILL TARGET:", JSON.stringify(firstTarget));
console.log("FIRST SNIPPET TEXT:", JSON.stringify(snipText));
console.log("");
for (const [s, n] of results) console.log(`${s}  ${n}`);
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\n${results.length - failed.length}/${results.length} passed`);
