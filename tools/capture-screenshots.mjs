/**
 * Captures 5 marketing screenshots of the live Keygarden site.
 * Run: node capture-screenshots.mjs
 */
import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';

const URL  = 'https://michaelnocito.github.io/keygarden/';
const OUT  = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'images', 'marketing');
const wait = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

async function openPage(browser, state) {
  const page = await browser.newPage();
  await page.addInitScript((s) => {
    try { localStorage.setItem('keygarden.v1', JSON.stringify(s)); } catch(e) {}
  }, state);
  await page.goto(URL, { waitUntil: 'networkidle' });
  await wait(2000); // let React render + CSS fade-in animations finish
  return page;
}

// Click a nav button by its label text via JS (reliable with React)
const clickNav = (page, text) =>
  page.evaluate((t) => {
    const btn = [...document.querySelectorAll('.kf-nav button')]
      .find(b => b.textContent.trim() === t);
    if (btn) btn.click();
  }, text);

(async () => {
  const browser = await chromium.launch({ headless: true });
  // 1440×900 at 2× device scale → crisp 2880×1800 PNGs
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });

  // ── Shot 1: Welcome overlay (true first-run) ───────────────────────────────
  console.log('Shot 1: welcome overlay...');
  {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try { localStorage.removeItem('keygarden.v1'); } catch(e) {}
    });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await wait(2500);
    await page.screenshot({ path: path.join(OUT, '01-welcome.png') });
    await page.close();
  }

  // ── Shot 2: Field picker — all 6 fields visible ───────────────────────────
  // welcomeSeen=true, no template → skips welcome, shows picker
  console.log('Shot 2: field picker...');
  {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try { localStorage.setItem('keygarden.v1', JSON.stringify({ welcomeSeen: true, muted: true, relaxOn: false })); } catch(e) {}
    });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await wait(2500);
    await page.screenshot({ path: path.join(OUT, '02-field-picker.png') });
    await page.close();
  }

  // ── Shot 3: Snippet / Phrases mode with partly-drawn sketch ───────────────
  console.log('Shot 3: snippet + sketch...');
  {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem('keygarden.v1', JSON.stringify({
          welcomeSeen: true, template: 'data', muted: true, relaxOn: false,
          level: 'Phrases',
          sketch: { current: 4, strokes: 110, finished: [0, 1, 2], pending: null },
        }));
      } catch(e) {}
    });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await wait(2000);
    // Click "Type code" via JS
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.kf-nav button')].find(b => b.textContent.trim() === 'Type code');
      if (btn) btn.click();
    });
    await wait(1200);
    await page.screenshot({ path: path.join(OUT, '03-snippet-phrases.png') });
    await page.close();
  }

  // ── Shot 4: Drill — wrong key pressed, spatial coaching visible ───────────
  console.log('Shot 4: drill + spatial coaching...');
  {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem('keygarden.v1', JSON.stringify({
          welcomeSeen: true, template: 'data', muted: true, relaxOn: false,
          sketch: { current: 1, strokes: 60, finished: [0], pending: null },
        }));
      } catch(e) {}
    });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await wait(2000);
    // Read target symbol, press a wrong key
    const target = await page.evaluate(() => {
      const el = document.querySelector('.kf-sym');
      return el ? el.textContent.trim() : '';
    });
    console.log(`   target symbol: "${target}" — pressing wrong key`);
    const wrongKey = (target === 'q' || target === 'Q') ? 'KeyW' : 'KeyQ';
    await page.locator('body').click();
    await wait(300);
    await page.keyboard.press(wrongKey);
    await wait(1200); // wait for red flash + coaching hint
    await page.screenshot({ path: path.join(OUT, '04-drill-coaching.png') });
    await page.close();
  }

  // ── Shot 5: Garden tab — several tiers unlocked ───────────────────────────
  // thresholds: wf=3, water=8, bh=15, bug=24, berry=35 → growth=40 unlocks first 5
  console.log('Shot 5: garden...');
  {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try {
        localStorage.setItem('keygarden.v1', JSON.stringify({
          welcomeSeen: true, template: 'data', muted: true, relaxOn: false,
          garden: { growth: 40, unlocked: ['wf', 'water', 'bh', 'bug', 'berry'] },
          sketch: { current: 3, strokes: 80, finished: [0, 1, 2], pending: null },
        }));
      } catch(e) {}
    });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await wait(2000);
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.kf-nav button')].find(b => b.textContent.trim() === 'Garden');
      if (btn) btn.click();
    });
    await wait(1200);
    await page.screenshot({ path: path.join(OUT, '05-garden.png') });
    await page.close();
  }

  await browser.close();
  console.log('\nDone:');
  ['01-welcome.png','02-field-picker.png','03-snippet-phrases.png',
   '04-drill-coaching.png','05-garden.png']
    .forEach(f => console.log(' ', path.join(OUT, f)));
})();
