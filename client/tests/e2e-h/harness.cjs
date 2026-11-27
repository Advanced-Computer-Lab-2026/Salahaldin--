const { chromium } = require('playwright-core');

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const ok = (data) => ({ status: 200, body: { success: true, data, error: null } });
const fail = (status, error, data = null) => ({ status, body: { success: false, data, error } });
const NET = { abort: true };

const USERS = {
  normal: { _id: 'u-normal', id: 'u-normal', role: 'NormalStudent', fullName: 'Omar Khaled', studentId: '52-10101' },
  advising: { _id: 'u-adv', id: 'u-adv', role: 'AdvisingStudent', fullName: 'Farah Hesham', studentId: '51-10606' },
  advisor: { _id: 'u-mona', id: 'u-mona', role: 'Advisor', fullName: 'Mona Saleh' },
  coordinator: { _id: 'u-salma', id: 'u-salma', role: 'Coordinator', fullName: 'Salma Nabil' }
};

class Mock {
  constructor(user) {
    this.user = user;
    this.routes = [];
    this.calls = [];
    this.unmatched = new Set();
  }

  on(method, pattern, reply) {
    this.routes.unshift({ method, pattern, reply });
    return this;
  }

  async handle(route) {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api/, '');
    const method = req.method();
    let body = null;
    try {
      body = req.postDataJSON();
    } catch (e) {
      body = req.postData();
    }
    this.calls.push({ method, path, search: url.search, body });
    if (method === 'GET' && path === '/users/me') return route.fulfill(json(ok(this.user)));
    const hit = this.routes.find((r) => r.method === method && (typeof r.pattern === 'string' ? r.pattern === path : r.pattern.test(path)));
    if (!hit) {
      this.unmatched.add(`${method} ${path}`);
      if (method === 'GET' && /notifications/.test(path)) return route.fulfill(json(ok({ notifications: [], unread: 0, unreadCount: 0 })));
      return route.fulfill(json(ok(null)));
    }
    const answer = typeof hit.reply === 'function' ? hit.reply({ path, body, search: url.searchParams, method }) : hit.reply;
    if (answer && answer.abort) return route.abort('failed');
    return route.fulfill(json(answer));
  }

  last(method, pattern) {
    return [...this.calls].reverse().find((c) => c.method === method && (typeof pattern === 'string' ? c.path === pattern : pattern.test(c.path)));
  }
}

function json(answer) {
  return { status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) };
}

let browser;
const results = [];

async function open(mock, path, { width = 1440, height = 1000 } = {}) {
  if (!browser) browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'Africa/Cairo' });
  // The menu starts collapsed in the app; the tests start with it open (once per tab, so a test can still close it).
  await context.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('e2e-menu')) {
        sessionStorage.setItem('e2e-menu', '1');
        localStorage.setItem('campusos-menu-open', '1');
      }
    } catch {
      /* storage blocked: the menu stays collapsed */
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.route('**/api/**', (route) => mock.handle(route));
  await page.goto(BASE + path);
  page.errors = errors;
  page.closeAll = () => context.close();
  return page;
}

async function noSideScroll(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 1) throw new Error(`page scrolls sideways by ${over}px at ${page.viewportSize().width}px`);
}

async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name} (${Date.now() - started} ms)`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log(`FAIL  ${name}\n      ${String(err.message).split('\n').slice(0, 4).join('\n      ')}`);
  }
}

async function both(name, mockFn, path, check) {
  for (const width of [1440, 390]) {
    await test(`${name} @${width}`, async () => {
      const mock = mockFn();
      const page = await open(mock, path, { width, height: width === 390 ? 844 : 1000 });
      try {
        await check(page, mock, width);
        await noSideScroll(page);
        if (page.errors.length) throw new Error(`console errors: ${page.errors.join(' | ')}`);
      } finally {
        await page.closeAll();
      }
    });
  }
}

async function one(name, mockFn, path, check, width = 1440) {
  await test(name, async () => {
    const mock = mockFn();
    const page = await open(mock, path, { width });
    try {
      await check(page, mock);
      if (page.errors.length) throw new Error(`console errors: ${page.errors.join(' | ')}`);
    } finally {
      await page.closeAll();
    }
  });
}

function expect(cond, message) {
  if (!cond) throw new Error(message);
}

async function seen(page, text, timeout = 5000) {
  await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout });
}

async function notSeen(page, text) {
  const n = await page.getByText(text, { exact: false }).count();
  const visible = n ? await page.getByText(text, { exact: false }).first().isVisible() : false;
  if (visible) throw new Error(`"${text}" should not be visible`);
}

async function finish() {
  if (browser) await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
  process.exitCode = failed.length ? 1 : 0;
}

function dd(page, label) {
  return page.locator(`button.dd[aria-label^="${label}:"], .field:has(> label:text-is("${label}")) button.dd`).first();
}

async function pick(page, label, option) {
  await dd(page, label).click();
  const options = page.locator('.ddm button[role="option"]');
  await options.first().waitFor();
  const n = await options.count();
  for (let i = 0; i < n; i += 1) {
    if ((await options.nth(i).textContent()).trim() === option) return options.nth(i).click();
  }
  throw new Error(`No "${option}" in the ${label} dropdown`);
}

module.exports = { ok, fail, NET, USERS, Mock, open, test, both, one, expect, seen, notSeen, noSideScroll, finish, dd, pick };
