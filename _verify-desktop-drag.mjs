import { chromium } from 'playwright-core';

const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function run() {
  const browser = await chromium.launch({ executablePath: edgePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://127.0.0.1:8088/tools/seat-planner/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  const payload = JSON.stringify({
    rows: 6, cols: 8,
    students: [{ id: 's_1', name: '张三' }, { id: 's_2', name: '李四' }],
    seatMap: {}, showNumber: false
  });
  await page.evaluate((p) => localStorage.setItem('teachtools_seat_planner_v1', p), payload);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  // 桌面端拖拽
  const card = await page.locator('.sp-student-list .student-card').first();
  const cell = await page.locator('.seat-cell').first();
  await card.dragTo(cell);
  await page.waitForTimeout(400);

  const seatMap = await page.evaluate(() => {
    const raw = localStorage.getItem('teachtools_seat_planner_v1');
    return raw ? JSON.parse(raw).seatMap : {};
  });
  const counts = await page.evaluate(() => ({
    assigned: document.getElementById('assignedCount')?.textContent,
    unassigned: document.getElementById('unassignedCount')?.textContent
  }));
  console.log('desktop drag seatMap:', JSON.stringify(seatMap));
  console.log('counts:', counts);
  await browser.close();
}
run().catch(e => { console.error(e); process.exit(1); });
