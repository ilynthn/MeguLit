// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
/* playwright-core for the browser tests (headless Edge, channel 'msedge'). The one place that finds it:
   1. MEGULIT_PLAYWRIGHT, a path to a playwright-core package (CI sets it to tools/playwright/node_modules/playwright-core);
   2. tools/playwright/node_modules/playwright-core (`npm ci --ignore-scripts` in tools/playwright, the version CI pins);
   3. the shared developer install on the maintainer's work disk.
   Not found on a developer machine: throws, and the test's own catch skips its browser part. Not found under CI
   (process.env.CI): prints why and exits 1, so the file fails instead of passing on a skip. Before this, CI had no
   playwright-core and the browser parts of about 60 test files were skipped on every run without anyone noticing. */
const path = require('node:path');

const candidates = process.env.MEGULIT_PLAYWRIGHT
  ? [process.env.MEGULIT_PLAYWRIGHT]
  : [path.join(__dirname, '..', '..', 'tools', 'playwright', 'node_modules', 'playwright-core'), 'H:/MeguLit-Work/pw/node_modules/playwright-core'];

let found = null, lastError = null;
for (const c of candidates) {
  try { found = require(c); break; } catch (e) { lastError = e; }
}

if (!found) {
  const why = `playwright-core not found (tried ${candidates.join(', ')}): ${lastError && lastError.message.split('\n')[0]}`;
  if (process.env.CI) {
    console.error(`::error::${why}. CI must run the browser tests: see the "playwright-core for the browser tests" step in .github/workflows/ci.yml.`);
    process.exit(1);
  }
  throw new Error(`${why}. Run \`npm ci --ignore-scripts\` in tools/playwright or set MEGULIT_PLAYWRIGHT.`);
}

/* Headless Edge still creates a window at the desktop's top left, and Windows draws its frame there: a dark empty panel over
   whatever the person at this PC is doing, a recorded game included (12-25). Every headless start is placed off the desktop. */
const OFF_DESKTOP = '--window-position=-32000,-32000';
const offDesktop = (options = {}) => options.headless === false || (options.args || []).some(a => a.startsWith('--window-position='))
  ? options : { ...options, args: [...(options.args || []), OFF_DESKTOP] };
const { chromium } = found, { launch, launchPersistentContext } = chromium;
chromium.launch = options => launch.call(chromium, offDesktop(options));
chromium.launchPersistentContext = (folder, options) => launchPersistentContext.call(chromium, folder, offDesktop(options));

module.exports = found;
