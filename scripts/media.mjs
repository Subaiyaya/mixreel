// README and social images, from the production build. node scripts/media.mjs <folder with an e2e run>
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, demoReady, open, root, serve } from '../e2e/lib.mjs';
const run = process.argv[2], img = join(root, 'docs/images');
copyFileSync(join(run, 'desktop-06-client.png'), join(img, 'client-page.png'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '2.6', '-t', '3.2', '-i', join(run, 'desktop-before-after.webm'), '-vf', 'fps=12,scale=720:-1', '-c:v', 'libwebp', '-q:v', '55', '-loop', '0', '-an', join(img, 'clip.webp')]);
const s = await serve(), b = await browser();
try {
  const { page } = await open(b, 'desktop', s.url, { locale: 'en-US', deviceScaleFactor: 1.5 }); await demoReady(page);
  await page.addStyleTag({ content: '.go{animation:none!important}' });
  await page.waitForTimeout(300); await page.screenshot({ path: join(img, 'hero.png'), clip: { x: 0, y: 0, width: 1280, height: 522 } });
  await page.setViewportSize({ width: 1200, height: 630 }); await page.addStyleTag({ content: '.hero{height:630px!important}.bar nav,.lang{display:none!important}.headline{max-width:none}.headline h1{font-size:64px!important}' });
  await page.waitForTimeout(400); await page.screenshot({ path: join(root, 'public/og.jpg'), type: 'jpeg', quality: 86 });
} finally { await b.close(); s.close(); }
