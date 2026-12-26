#!/usr/bin/env node

/**
 * Captures screenshots of the Meridian web-timeline in day view and grid view.
 * Run this after `npm run serve` starts the dev server.
 *
 * Usage: npm run capture-screenshots
 */

import { chromium } from 'playwright';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { mkdirSync } from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const screenshotsDir = resolve(__dirname, 'screenshots');

// Birth date baked into the mock fixture (app/tests/fixtures/mock-timeline.json).
const MOCK_BIRTH_DATE = '1990-04-12';

// Minimal fake owner-role JWT (unsigned payload only — the mock dev server
// ignores the Authorization header and the client never verifies the
// signature, it only decodes the payload for display). Without a token
// identifying an elevated viewer, the app hides the Subway/Grid view
// switcher entirely (it's meaningless for an unauthenticated public visitor),
// which would otherwise make it impossible to capture the grid view.
// Payload: {"role":"owner"} — same pattern as FRIENDS_TOKEN in grid.spec.js.
const OWNER_TOKEN =
  'eyJhbGciOiJIUzI1NiJ9' +
  '.eyJyb2xlIjoib3duZXIifQ' +
  '.mocksig';

// Create screenshots directory if it doesn't exist
mkdirSync(screenshotsDir, { recursive: true });

/**
 * Scroll the timeline so the given ISO date is centred in the viewport.
 * Uses the same Y-position formula as main.js (see app/js/lines.js#timeToY).
 * Mirrors the `scrollToDate` helper in app/tests/integration/desktop.spec.js.
 */
async function scrollToDate(page, isoDate) {
  await page.evaluate(({ targetDate, birthDate }) => {
    const birth  = new Date(birthDate);
    const today  = new Date();
    today.setHours(0, 0, 0, 0);
    const totalH = Number(document.getElementById('timeline-svg').getAttribute('height'));
    const ratio  = (today - new Date(targetDate)) / (today - birth);
    const y      = ratio * totalH;
    const c      = document.getElementById('timeline-container');
    c.scrollTop  = Math.max(0, y - c.clientHeight / 2);
    return new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
  }, { targetDate: isoDate, birthDate: MOCK_BIRTH_DATE });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });

  try {
    // Try common dev-server ports in turn. A successful page load isn't
    // enough to confirm we're on the right app — another process can be
    // squatting one of these ports — so each candidate is only accepted
    // once the Meridian timeline SVG actually renders.
    const candidatePorts = [3000, 3001, 3002];
    let connected = false;
    for (const port of candidatePorts) {
      const url = `http://localhost:${port}/?token=${OWNER_TOKEN}`;
      console.log(`📸 Trying ${url}...`);
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 3000 });
        await page.waitForFunction(
          () => Number(document.getElementById('timeline-svg')?.getAttribute('height')) > 0,
          { timeout: 5000 },
        );
        console.log(`✅ Connected to Meridian at ${url}`);
        connected = true;
        break;
      } catch {
        console.log(`  ↳ not the Meridian app, or not reachable on port ${port}`);
      }
    }
    if (!connected) {
      throw new Error(`Could not find the Meridian dev server on ports ${candidatePorts.join(', ')}. Is \`npm run serve\` running?`);
    }

    // Allow a brief moment for any animations to settle
    await page.waitForTimeout(1000);

    // Scroll to a date range dense with events across most line families
    // (employment, travel + flights, books, concerts, film/TV, fitness) so
    // the screenshot actually shows the branching subway map, rather than
    // the near-empty present day the view loads at by default.
    console.log('📍 Scrolling to 2023-03-01 (event-dense window)...');
    await scrollToDate(page, '2023-03-01');
    await page.waitForTimeout(500);

    // Screenshot 1: Day view (subway map)
    const dayViewPath = resolve(screenshotsDir, 'day-view.png');
    console.log(`📸 Capturing day view (subway map)...`);
    await page.screenshot({ path: dayViewPath });
    console.log(`✅ Saved: ${dayViewPath}`);

    // Screenshot 2: Grid view (week grid)
    console.log('📸 Switching to grid view...');
    await page.locator('.view-btn[data-view="grid"]').click();
    await page.waitForFunction(
      () => {
        const container = document.getElementById('week-grid-container');
        return container && !container.hasAttribute('hidden');
      },
      { timeout: 5000 },
    );

    // Allow grid to render
    await page.waitForTimeout(1000);

    const gridViewPath = resolve(screenshotsDir, 'grid-view.png');
    console.log(`📸 Capturing grid view...`);
    await page.screenshot({ path: gridViewPath });
    console.log(`✅ Saved: ${gridViewPath}`);

    console.log('\n✨ Screenshots captured successfully!');
    console.log(`📁 Location: ${screenshotsDir}/`);
  } catch (error) {
    console.error('❌ Error capturing screenshots:', error.message);
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
