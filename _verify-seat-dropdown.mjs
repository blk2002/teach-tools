import { chromium, devices } from 'playwright-core';
import path from 'path';

const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const outDir = 'D:/TeachTools/teachtools/.workbuddy';

async function run() {
  const browser = await chromium.launch({ executablePath: edgePath, headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 3,
    userAgent: devices['iPhone 13'].userAgent.replace(/iPhone; CPU iPhone OS [0-9_]+/, 'iPhone; CPU iPhone OS 17_0')
  });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:8088/tools/seat-planner/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);

  await page.click('#mobileMoreBtn');
  await page.waitForTimeout(200);

  const info = await page.evaluate(() => {
    const dropdown = document.getElementById('mobileMoreDropdown');
    const wrapper = document.querySelector('.sp-toolbar--mobile-settings');
    return {
      wrapperHasOpen: wrapper ? wrapper.classList.contains('open') : false,
      dropdownDisplay: dropdown ? getComputedStyle(dropdown).display : null
    };
  });
  console.log(JSON.stringify(info, null, 2));

  await page.screenshot({ path: path.join(outDir, 'seat-mobile-dropdown.png'), fullPage: false });
  await browser.close();
}
run().catch(e => { console.error(e); process.exit(1); });
