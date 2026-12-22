// Captures the real Page Hero UI (local app, demo workspace) as the video's pictures.
// Usage: node video/capture/capture.cjs   (API and web dev servers must be running)
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const OUT = path.join(__dirname, '../assets/ui'); const B = 'http://localhost:5173';
(async () => {
  const b = await chromium.launch(); const x = await b.newContext({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 }); const p = await x.newPage();
  await p.addInitScript(() => { localStorage.theme = 'light'; addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*{caret-color:transparent!important} a[href*="wa.me"],.fixed.bottom-6.right-6,.fixed.bottom-5.right-5{display:none!important}'; document.head.append(s); }); });
  const meta = {};
  // Saves the screen as live HTML, not a picture, so text, icons and charts stay sharp at any zoom.
  let css = '';
  const shot = async (n) => {
    const r = await p.evaluate(() => {
      document.querySelectorAll('input,textarea').forEach((i) => { i.setAttribute('value', i.value); if (i.checked) i.setAttribute('checked', ''); else i.removeAttribute('checked'); });
      document.querySelectorAll('select').forEach((s) => [...s.options].forEach((o) => o.toggleAttribute('selected', o.selected)));
      const scrolled = [...document.querySelectorAll('body *')].filter((e) => e.scrollTop > 2 && !e.dataset.s).map((e) => { const y = e.scrollTop; [...e.children].forEach((c) => { c.dataset.top = y; }); return y; });
      const sheets = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((x) => x.cssText).join('\n'); } catch { return ''; } }).join('\n');
      return { html: document.body.outerHTML, cls: document.documentElement.className, sheets, scrolled };
    });
    if (r.scrolled.length) console.log(n, 'has scrolled areas', r.scrolled);
    if (r.sheets.length > css.length) css = r.sheets;
    const html = r.html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/(https?:\/\/localhost:5173)?\/src\/assets\/avatars\//g, '../../../web/src/assets/avatars/').replace(/"\/favicon\.svg/g, '"../../../web/public/favicon.svg')
      .replace(/<img[^>]*sample-customer[^>]*>/g, '<span class="cust"><img src="../../../web/src/assets/avatars/dog.svg" alt=""></span>');
    fs.writeFileSync(`${OUT}/${n}.html`, `<!doctype html><html lang="en" class="${r.cls}"><head><meta charset="utf-8"><link rel="stylesheet" href="app.css"></head>${html}</html>\n`);
  };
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

  const fonts = [['Manrope', 'manrope'], ['Geist Mono', 'geist-mono']].map(([f, k]) => `@font-face{font-family:"${f}";src:url(../fonts/${k}-latin-wght-normal.woff2);font-weight:100 900}`).join('\n');
  fs.writeFileSync(OUT + '/app.css', `${fonts}\n${css}\n*,*::before,*::after{animation:none!important;transition:none!important}\nhtml,body{overflow:hidden}\n::-webkit-scrollbar{display:none}\n.cust{display:block;width:100%;height:100%;background:#f59e0b;position:relative;overflow:hidden;border-radius:inherit}.cust img{position:absolute;left:0;bottom:-4%;width:100%;height:96%;object-fit:contain;object-position:bottom}\n`);
  fs.writeFileSync(OUT + '/meta.js', 'window.UI_META=' + JSON.stringify(meta)); console.log(meta); await b.close();
})();
