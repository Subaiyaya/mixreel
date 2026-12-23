// Quick look: screenshots only. node e2e/look.mjs <outdir> [desktop|mobile] [lang]
import { join } from 'node:path';
import { browser, demoReady, dir, open, serve } from './lib.mjs';
const out = dir(process.argv[2]), sizes = (process.argv[3] ?? 'desktop,mobile').split(','), l = process.argv[4];
const s = await serve(), b = await browser();
try {
  for (const size of sizes) {
    const { page, errors, outside, ctx } = await open(b, size, s.url);
    await demoReady(page); if (l) await page.click(`[data-lang=${l}]`);
    await page.waitForTimeout(500);
    const shot = (n, o) => page.screenshot({ path: join(out, `${size}-${n}.png`), ...o });
    await shot('1-idle'); await page.click('#play'); await page.waitForTimeout(1300); await shot('2-raw');
    await page.waitForTimeout(1500); await shot('3-mixed'); await page.click('#play'); await page.waitForTimeout(200); await shot('4-full', { fullPage: true });
    console.log(size, 'errors', errors, 'outside', outside); await ctx.close();
  }
} finally { await b.close(); s.close(); }
