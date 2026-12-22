// Usage: node video/render.cjs frames <outDir> [workers] [firstFrame]   |   node video/render.cjs still <out.jpg> <t> [<t>...]
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const FPS = 30, DUR = 45.5, url = 'file://' + path.join(__dirname, 'scene.html');
(async () => {
  const [mode, out, ...rest] = process.argv.slice(2); const browsers = [];
  // Drawn at 4K (2x). One browser per worker, so they really run side by side.
  const open = async () => { const b = await chromium.launch({ args: ['--allow-file-access-from-files'] }); browsers.push(b); const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }); p.on('pageerror', (e) => { console.error(e); process.exit(1); }); await p.goto(url); await p.evaluate(() => window.ready); return p; };
  if (mode === 'still') { const p = await open(); for (const t of rest) { await p.evaluate((t) => seek(t), +t); await p.screenshot({ path: out.replace('%', String(Math.round(t * 100)).padStart(5, '0')), type: 'jpeg', quality: 85 }); } }
  else { fs.mkdirSync(out, { recursive: true }); const N = Math.round(DUR * FPS); let i = +rest[1] || 0;
    await Promise.all(Array.from({ length: +rest[0] || 4 }, async () => { const p = await open(); while (i < N) { const n = i++; await p.evaluate((t) => seek(t), n / FPS); await p.screenshot({ path: `${out}/${String(n).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 94 }); } })); }
  await Promise.all(browsers.map((b) => b.close()));
})();
