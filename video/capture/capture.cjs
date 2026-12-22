// Captures the real Page Hero UI (local app, demo workspace) as the video's pictures.
// Usage: node video/capture/capture.cjs   (API and web dev servers must be running)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '../assets/ui'); const B = 'http://localhost:5173';
(async () => {
  const b = await chromium.launch(); const x = await b.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 }); const p = await x.newPage();
  await p.addInitScript(() => { localStorage.theme = 'light'; addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*{caret-color:transparent!important} a[href*="wa.me"],.fixed.bottom-6.right-6,.fixed.bottom-5.right-5{display:none!important}'; document.head.append(s); }); });
  const meta = {}; const shot = async (n, o = {}) => { await p.evaluate(() => { const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) if (w.currentNode.data.startsWith('m_mock_')) w.currentNode.data = 'm_' + w.currentNode.data.slice(7); }); return p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 93, ...o }); };
  const box = async (l) => { const r = await l.boundingBox(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
  await p.goto(B + '/auth'); await p.waitForSelector('input[type=email]');
  await p.fill('input[type=email]', 'owner@demo.pagehero.test'); await p.fill('input[type=password]', 'demo12345'); await p.keyboard.press('Enter'); await p.waitForURL(/dashboard|inbox|app/); await p.waitForTimeout(1500);

  await p.goto(B + '/inbox'); await p.waitForSelector('text=Olivia Martinez'); await p.waitForTimeout(1200);
  await shot('inbox-empty'); meta.rows = [];
  for (const n of ['Muhammad Ahmed', 'Olivia Martinez', 'Liam Johnson', 'Aisha Rahman', 'Noah Williams', 'Sofia Rossi', 'Ethan Brown', 'Mei Chen', 'Lucas Silva']) meta.rows.push(await box(p.locator('button,a,li').filter({ hasText: n }).last()));
  await p.click('text=Muhammad Ahmed Khan'); await p.waitForTimeout(1500); await p.mouse.move(700, 5); await shot('inbox-open');

  await p.goto(B + '/employees'); await p.click('text=Edit access'); await p.waitForTimeout(900);
  const tab = async (t) => { await p.locator('button', { hasText: t }).filter({ visible: true }).first().click(); await p.waitForTimeout(450); };
  const sw = (t) => p.getByRole('switch', { name: t });
  await tab('Privacy'); await p.locator('button', { hasText: 'Everything' }).last().click(); await p.waitForTimeout(400);
  await tab('Pages'); await shot('access-1'); meta.pagesSwitch = await box(p.locator('[role=switch]').nth(2)); await p.locator('[role=switch]').nth(2).click(); await p.waitForTimeout(450); await shot('access-2');
  await tab('Permissions'); await shot('access-3'); const read = p.locator('button,label', { hasText: 'Read' }).last(); meta.read = await box(read); await read.click(); await p.waitForTimeout(450); await shot('access-4');
  await tab('Privacy'); await shot('access-5'); const part = p.locator('label,button', { hasText: 'Partial' }).first(); meta.partial = await box(part); await part.click(); await p.waitForTimeout(450); await shot('access-6');
  meta.phone = await box(sw('Phone number')); await sw('Phone number').click(); await p.waitForTimeout(450); await shot('access-7');

  await p.goto(B + '/dashboard'); await p.waitForSelector('text=Messages over time'); await p.waitForTimeout(2000); await shot('dashboard');

  const id = await p.evaluate(async () => {
    const pages = await (await fetch('/api/pages')).json(), t = await (await fetch('/api/templates')).json(); const P = pages.pages || pages, T = t.templates || t;
    const pid = P.find((q) => q.name.startsWith('North')).id;
    return (await (await fetch('/api/campaigns', { method: 'POST', headers: { 'x-requested-with': 'pagehero', 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Order updates', page_ids: [pid], template_id: T.find((q) => q.name === 'shipping_update' && q.page_id === pid).id, variable_values: ['{name}', '#10482', 'Friday'], compliance_confirmed: true, launch: true }) })).json()).id;
  });
  await p.goto(B + '/campaigns/' + id); await p.waitForSelector('text=Recipients'); let n = 0; meta.campaign = [];
  for (let i = 0; i < 70; i++) { const st = await p.evaluate(() => document.querySelector('main').innerText); const pct = +(st.match(/(\d+)%/) || [])[1]; if (!meta.campaign.length || meta.campaign.at(-1) !== pct) { await shot('campaign-' + String(n++).padStart(2, '0')); meta.campaign.push(pct); } if (pct === 100) break; await p.waitForTimeout(120); }
  await p.waitForTimeout(700); await shot('campaign-' + String(n - 1).padStart(2, '0'));
  fs.writeFileSync(OUT + '/meta.js', 'window.UI_META=' + JSON.stringify(meta)); console.log(meta); await b.close();
})();
