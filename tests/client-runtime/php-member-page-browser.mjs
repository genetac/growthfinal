#!/usr/bin/env node
// Browser check of the PHP kit's member page (/mano) on the pages rebuilt from the Node source (plan Phase 8).
//
//   node tests/client-runtime/php-member-page-browser.mjs <extracted-php-kit> [screenshot-dir]
//
// Needs PHP 8.2+ and Playwright with Chromium. The script prepares the kit's own sample database
// (php-member-page-prep.php: loyalty on, two tiers with a points boost, referrals on), serves the kit with
// `php -S` exactly as local-test/start-mac-linux.sh does, and walks the page on a phone-sized and a desktop
// screen:
//   - a customer registers, joins the program and sees their friend code and "no tier yet" with what is missing;
//   - the newsletter switch is turned on and is still on after a reload (a consent record, read back from the API);
//   - after a completed order the page shows the tier and its boost;
//   - a second customer joins with the first one's code; after their first order the first customer sees the
//     invitation as rewarded;
//   - the owner signs in and sees the launch checklist, the health view and the simulator on the review page, and runs
//     the ledger check.
// It fails on any page error, any failed request other than the expected "not signed in" answers, or any check.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const here = dirname(fileURLToPath(import.meta.url));
const kit = resolve(process.argv[2] || '');
const shots = resolve(process.argv[3] || '/tmp/php-member-page-shots');
if (!existsSync(join(kit, 'public_html/mano.html')) || !existsSync(join(kit, 'local-test/router.php'))) {
  console.error('Usage: node tests/client-runtime/php-member-page-browser.mjs <extracted-php-kit> [screenshot-dir]');
  process.exit(1);
}
mkdirSync(shots, { recursive: true });
copyFileSync(join(here, 'php-member-page-prep.php'), join(kit, 'php-member-page-prep.php'));
const php = (...args) => execFileSync('php', ['php-member-page-prep.php', '.', ...args], { cwd: kit, encoding: 'utf8' });
const port = await new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
if (!existsSync(join(kit, 'almachaab-app/config.php'))) execFileSync('php', ['make-config.php', join(kit, 'almachaab-app'), String(port)], { cwd: join(kit, 'local-test') });
php('setup');
const server = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', '../public_html', 'router.php'], { cwd: join(kit, 'local-test'), stdio: 'ignore' });
const base = `http://127.0.0.1:${port}`;
for (let i = 0; i < 50; i++) { try { await fetch(base + '/robots.txt'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

const checks = [];
const check = (ok, label) => { if (!ok) throw new Error('FAIL: ' + label); checks.push(label); };
// CHROMIUM_PATH lets the check use an already installed browser when the repository's Playwright expects another build.
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  for (const [label, options] of [['phone', devices['Pixel 7']], ['desktop', { viewport: { width: 1280, height: 900 } }]]) {
    const problems = [];
    const open = async () => {
      const ctx = await browser.newContext({ ...options, locale: 'lt-LT' });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => problems.push(`${label} page error: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error' && !/401|Unauthorized/i.test(m.text())) problems.push(`${label} console: ${m.text()}`); });
      page.on('response', (r) => { if (r.status() >= 400 && !(r.status() === 401 && r.url().includes('/api/'))) problems.push(`${label} ${r.status()} ${r.url()}`); });
      return { ctx, page };
    };
    const register = async (page, name, email) => {
      await page.goto(base + '/mano');
      await page.getByRole('button', { name: 'Sukurti paskyrą' }).first().click();
      await page.getByPlaceholder('Jūsų vardas').fill(name);
      await page.getByPlaceholder('name@example.com').fill(email);
      await page.getByPlaceholder('Bent 8 simboliai').fill('slaptas-zodis-123');
      await page.locator('form.account-form button[type=submit]').click();
      await page.getByRole('heading', { name: 'Lojalumo programa' }).waitFor();
    };
    const join_ = async (page, code) => {
      const box = page.locator('section.account-loyalty');
      await box.getByLabel(/Sutinku su lojalumo programos/).check();
      await box.getByLabel(/Man yra 18 metų/).check();
      if (code) await box.getByLabel(/Draugo kodas/).fill(code);
      await box.getByRole('button', { name: 'Prisijungti' }).click();
      await box.getByText('✓ Jūs dalyvaujate lojalumo programoje.', { exact: false }).waitFor();
    };
    const a = await open();
    const emailA = `vika-${label}@example.lt`;
    await register(a.page, 'Vika', emailA);
    check(await a.page.getByLabel('Draugo kodas (nebūtina):').count() === 1, `${label}: the join form offers a box for a friend's code`);
    await a.page.screenshot({ path: join(shots, `${label}-1-join.png`), fullPage: true });
    await join_(a.page, '');
    const tierBox = a.page.locator('[aria-label="Narystės lygis"]');
    await tierBox.waitFor();
    check((await tierBox.innerText()).includes('Jūsų lygis: dar be lygio') && (await tierBox.innerText()).includes('Iki lygio „Sidabrinis“ trūksta 20 €'), `${label}: no tier yet, with what is missing`);
    const code = (await a.page.locator('[aria-label="Pakviesk draugą"] code').innerText()).trim();
    check(/^[A-Z0-9-]{4,16}$/.test(code), `${label}: the member sees their own friend code (${code})`);
    const news = a.page.getByLabel(/Noriu gauti naujienas/);
    check(!(await news.isChecked()), `${label}: newsletter starts off`);
    await news.click(); // the box follows the server's answer, so it is clicked rather than "checked"
    await a.page.getByText('Gausite mūsų naujienas el. paštu.').waitFor();
    await a.page.reload();
    await a.page.getByLabel(/Noriu gauti naujienas/).waitFor();
    check(await a.page.getByLabel(/Noriu gauti naujienas/).isChecked(), `${label}: the newsletter choice is kept after a reload`);
    const apiNews = await a.page.evaluate(() => fetch('/api/me/newsletter').then((r) => r.json()));
    check(apiNews.subscribed === true && apiNews.email === `vika-${label}@example.lt`, `${label}: the PHP API records the consent`);
    php('order', emailA, '25');
    await a.page.reload();
    await tierBox.waitFor();
    const tierText = await tierBox.innerText();
    check(tierText.includes('Jūsų lygis: Sidabrinis') && tierText.includes('+10% taškų'), `${label}: after a 25 € order the tier and its boost are shown`);
    await a.page.screenshot({ path: join(shots, `${label}-2-member.png`), fullPage: true });

    const b = await open();
    const emailB = `tomas-${label}@example.lt`;
    await register(b.page, 'Tomas', emailB);
    await join_(b.page, code.toLowerCase());
    check(await b.page.getByText('Draugo kodas priimtas', { exact: false }).count() === 1, `${label}: a friend's code is accepted at joining (typed in lower case)`);
    await b.page.screenshot({ path: join(shots, `${label}-3-friend.png`), fullPage: true });
    php('order', emailB, '10');
    await a.page.reload();
    await a.page.locator('[aria-label="Pakviesk draugą"]').waitFor();
    check((await a.page.locator('[aria-label="Pakviesk draugą"]').innerText()).includes('Pakviesta: 1 · apdovanota: 1'), `${label}: the invitation shows as rewarded after the friend's first order`);
    await a.ctx.close(); await b.ctx.close();
    if (problems.length) throw new Error('FAIL: ' + problems.join('\n'));
    checks.push(`${label}: no page errors and no failed requests`);
  }
  // The owner's review page on the PHP API: launch checklist, health and the simulator (Phase 10), phone and desktop.
  const ownerPassword = 'local-owner-' + Math.random().toString(36).slice(2, 10);
  php('owner', ownerPassword);
  for (const [label, options] of [['phone', devices['Pixel 7']], ['desktop', { viewport: { width: 1280, height: 900 } }]]) {
    const ctx = await browser.newContext({ ...options });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(base + '/admin');
    const login = await page.evaluate((pw) => fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) }).then((r) => r.status), ownerPassword);
    check(login === 200, `${label}: the owner signs in`);
    const r = await page.goto(base + '/engagement-review.html');
    check(r.status() === 200, `${label}: the review page is served`);
    await page.locator('#launch li').first().waitFor();
    const launch = await page.locator('#launch').innerText();
    check(launch.includes('Prizai už taškus') && launch.includes('Ko reikia iš paslaugų teikėjo'), `${label}: the launch checklist is shown`);
    check((await page.locator('#health li').count()) === 6, `${label}: the health view has its six items`);
    await page.locator('#sim-amount').fill('30');
    await page.locator('#sim-excluded').fill('5,50');
    await page.locator('#sim-go').click();
    await page.locator('#sim-out').filter({ hasText: 'Points:' }).waitFor();
    check((await page.locator('#sim-out').innerText()).startsWith('Points: 24'), `${label}: the simulator shows 24 points for €30 with €5.50 not earning`);
    await page.screenshot({ path: join(shots, `${label}-4-owner-review.png`), fullPage: false });
    await page.locator('#px-check').click();
    await page.locator('#px-out').filter({ hasText: 'The ledger is consistent.' }).waitFor();
    checks.push(`${label}: the ledger check on the review page says the ledger is consistent`);
    await page.locator('#h-launch').screenshot({ path: join(shots, `${label}-5-launch-heading.png`) });
    // Lithuanian, chosen with the switch in the header and remembered in this browser.
    await page.locator('#lang').selectOption('lt');
    await page.waitForURL(/lang=lt/);
    await page.locator('#launch li').first().waitFor();
    check((await page.locator('#h-launch').innerText()) === 'Prieš paleidimą ir kasdien' && (await page.locator('#sim-go').innerText()) === 'Rodyti', `${label}: the review page switches to Lithuanian`);
    await page.locator('#px-check').click();
    await page.locator('#px-out').filter({ hasText: 'Žurnalas tvarkingas.' }).waitFor();
    await page.goto(base + '/engagement-review.html');
    await page.locator('#launch li').first().waitFor();
    check((await page.locator('#h-launch').innerText()) === 'Prieš paleidimą ir kasdien', `${label}: the choice is remembered`);
    await page.screenshot({ path: join(shots, `${label}-6-owner-review-lt.png`), fullPage: false });
        check(errors.length === 0, `${label}: no page errors or server errors on the review page (${errors.join('; ')})`);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(JSON.stringify({ status: 'PASS', checks, screenshots: shots }, null, 2));
