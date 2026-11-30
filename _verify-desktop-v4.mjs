import { chromium } from 'playwright-core';

const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';

async function run() {
  const browser = await chromium.launch({ executablePath: edgePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://127.0.0.1:8088/', { waitUntil: 'networkidle' });

  await page.evaluate(async () => {
    const hero = document.getElementById('homeHero');
    const dash = document.getElementById('homeDashboard');
    if (hero) hero.style.display = 'none';
    if (dash) dash.style.display = 'block';
    if (window._renderWeather) {
      window._renderWeather({
        current: { weather_code: 0, temperature_2m: 31, apparent_temperature: 35, relative_humidity_2m: 45, wind_speed_10m: 7 },
        daily: { time: ['2026-09-07'], weather_code: [0], temperature_2m_max: [35], temperature_2m_min: [23], precipitation_probability_max: [0], sunrise: ['2026-09-07T06:02'], sunset: ['2026-09-07T18:39'] },
        hourly: { time: ['2026-09-07T12:00'], weather_code: [1], temperature_2m: [30], precipitation_probability: [0] }
      }, '武汉');
    }
    if (window._initDashClock) window._initDashClock();
  });

  await page.waitForTimeout(300);

  const info = await page.evaluate(() => {
    const compact = document.querySelector('.dash-wn__compact');
    const range = document.getElementById('dashWeatherRange');
    const cityTitle = document.getElementById('dashCityName');
    const wMain = document.querySelector('.dash-wn__main');
    const wMeta = document.querySelector('.dash-wn__meta');
    const wDesc = document.querySelector('.dash-weather-now > .dash-wn__desc');
    const s = (el) => el ? getComputedStyle(el).display : 'null';
    return {
      compact: s(compact),
      range: s(range),
      cityTitle: s(cityTitle),
      wMain: s(wMain),
      wMeta: s(wMeta),
      wDesc: s(wDesc)
    };
  });

  console.log(JSON.stringify(info, null, 2));
  await browser.close();
}
run().catch(e => { console.error(e); process.exit(1); });
