import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { defineConfig, type Plugin } from 'vite';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Compiles the client page (src/review) into strings the app can write into an exported .html. */
function reviewAssets(): Plugin {
  const id = '\0virtual:review-assets';
  return {
    name: 'review-assets',
    resolveId: (s) => (s === 'virtual:review-assets' ? id : null),
    async load(s) {
      if (s !== id) return null;
      const r = await build({
        entryPoints: { player: at('./src/review/main.ts'), style: at('./src/review/review.css') },
        bundle: true, minify: true, write: false, format: 'iife', target: 'es2020', outdir: 'x', charset: 'utf8', legalComments: 'none',
        metafile: true,
      });
      for (const f of Object.keys(r.metafile.inputs)) this.addWatchFile(at(`./${f}`));
      const text = (ext: string) => r.outputFiles.find((f) => f.path.endsWith(ext))!.text;
      const font = readFileSync(at('./src/assets/fonts/poster.woff2')).toString('base64');
      return `export const js=${JSON.stringify(text('.js'))};export const css=${JSON.stringify(text('.css'))};export const font=${JSON.stringify(font)};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [reviewAssets()],
  worker: { format: 'es' },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 600 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as Parameters<typeof defineConfig>[0]);
