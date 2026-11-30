import { chromium } from 'file:///C:/Users/86173/.workbuddy/binaries/node/workspace/node_modules/playwright-core/index.mjs';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
});

const url = 'http://localhost:8099/tools/courseware/index.html';

for (const [name, viewport] of [
  ['desktop', { width: 1280, height: 800 }],
  ['mobile', { width: 375, height: 812 }],
]) {
  const page = await browser.newPage({ viewport });
  const failed = [];
  page.on('requestfailed', r => failed.push(r.url()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `test/_dev-veil-${name}.png` });
  const veilVisible = await page.evaluate(() => {
    const v = document.getElementById('devVeil');
    if (!v) return false;
    const cs = getComputedStyle(v);
    return cs.position === 'fixed' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.9;
  });
  console.log(`${name}: veilVisible=${veilVisible}, failedRequests=${failed.length}`);
  await page.close();
}
await browser.close();
