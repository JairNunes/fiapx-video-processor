// Captures the README screenshots from a running stack (`docker compose up -d --build`).
// It drives the real web UI with the Chrome that is already installed, while a
// second user keeps uploading through the API so the Grafana dashboard has data.
//
//   SAMPLES_DIR  folder with sample .mp4 files and one `corrupted.mp4`
//   OUT_DIR      where web-ui.png and grafana.png are written
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://localhost:8080';
const GRAFANA = process.env.GRAFANA_URL || 'http://localhost:3030';
const SAMPLES = path.resolve(process.env.SAMPLES_DIR || path.join(__dirname, '../../samples'));
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, '../../docs/images'));
const LOAD_SECONDS = Number(process.env.LOAD_SECONDS || 150);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randomPassword = () => 'demo-' + Math.random().toString(36).slice(2, 12);

async function postJson(pathname, body) {
  const res = await fetch(BASE + pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${pathname} -> HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

async function registerThroughApi() {
  const email = `load-${Date.now()}@fiapx.local`;
  const password = randomPassword();
  await postJson('/api/auth/register', { name: 'Load Generator', email, password });
  const { accessToken } = await postJson('/api/auth/login', { email, password });
  return accessToken;
}

async function waitForApi() {
  for (let attempt = 1; attempt <= 60; attempt += 1) {
    try {
      return await registerThroughApi();
    } catch (err) {
      console.log(`api not ready (${err.message}), attempt ${attempt}`);
      await sleep(5000);
    }
  }
  throw new Error('the API did not become ready');
}

async function uploadOne(token, file) {
  const form = new FormData();
  form.append('videos', new Blob([fs.readFileSync(file)], { type: 'video/mp4' }), path.basename(file));
  const res = await fetch(BASE + '/api/videos', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return res.status;
}

async function generateLoad(token, videos, corrupted) {
  const until = Date.now() + LOAD_SECONDS * 1000;
  let round = 0;
  while (Date.now() < until) {
    round += 1;
    const batch = round % 3 === 0 ? [...videos, corrupted] : videos;
    const codes = await Promise.all(batch.map((file) => uploadOne(token, file).catch(() => 0)));
    console.log(`load round ${round}: HTTP ${codes.join(' ')}`);
    await sleep(10000);
  }
}

async function captureWebUi(browser, videos) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    deviceScaleFactor: 2,
    locale: 'en-US',
  });
  const page = await context.newPage();
  const email = `demo-${Date.now()}@fiapx.local`;
  const password = randomPassword();

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.click('[data-tab="register"]');
  await page.fill('#registerForm input[name=name]', 'Demo User');
  await page.fill('#registerForm input[name=email]', email);
  await page.fill('#registerForm input[name=password]', password);
  await page.click('#registerForm button[type=submit]');
  await sleep(2000);
  if (!(await page.isVisible('#appView'))) {
    await page.click('[data-tab="login"]').catch(() => {});
    await page.fill('#loginForm input[name=email]', email);
    await page.fill('#loginForm input[name=password]', password);
    await page.click('#loginForm button[type=submit]');
  }
  await page.waitForSelector('#appView', { state: 'visible', timeout: 20000 });

  await page.setInputFiles('#fileInput', videos);
  await sleep(500);
  await page.click('#uploadBtn');

  // Prefer a frame where some videos are done and others are still in the queue.
  const target = path.join(OUT, 'web-ui.png');
  const deadline = Date.now() + 180000;
  let saved = false;
  while (Date.now() < deadline) {
    const text = await page.innerText('#videosBody').catch(() => '');
    const rows = await page.locator('#videosBody tr').count();
    const done = (text.match(/Done/g) || []).length;
    const waiting = (text.match(/Queued|Processing/g) || []).length;
    if (rows >= videos.length && done >= 1 && waiting >= 1 && !saved) {
      await page.screenshot({ path: target });
      saved = true;
      console.log(`web-ui.png: ${done} done, ${waiting} waiting`);
    }
    if (rows >= videos.length && waiting === 0) {
      if (!saved) {
        await page.screenshot({ path: target });
        saved = true;
        console.log(`web-ui.png: all ${done} done`);
      }
      break;
    }
    await sleep(700);
  }
  if (!saved) {
    await page.screenshot({ path: target });
    console.log('web-ui.png: timed out waiting, saved the current state');
  }
  await context.close();
}

async function captureGrafana(browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    deviceScaleFactor: 1.5,
    locale: 'en-US',
  });
  const page = await context.newPage();
  await page.goto(`${GRAFANA}/d/fiapx-overview?orgId=1&from=now-5m&to=now&kiosk`, { waitUntil: 'networkidle' });
  await sleep(10000);
  await page.screenshot({ path: path.join(OUT, 'grafana.png') });
  console.log('grafana.png:', await page.title());
  await context.close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const all = fs.readdirSync(SAMPLES).filter((name) => name.endsWith('.mp4')).sort();
  const corrupted = path.join(SAMPLES, 'corrupted.mp4');
  const videos = all.filter((name) => name !== 'corrupted.mp4').map((name) => path.join(SAMPLES, name));
  if (!videos.length || !fs.existsSync(corrupted)) throw new Error(`no samples in ${SAMPLES}`);

  const loadToken = await waitForApi();
  const load = generateLoad(loadToken, videos, corrupted);

  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await sleep(15000); // let the queue build up before opening the UI
    await captureWebUi(browser, videos);
    await load;
    await sleep(15000);
    await captureGrafana(browser);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
