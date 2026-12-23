// Type-check and bundle at the same time; the build fails if either one does.
import { spawn } from 'node:child_process';
const run = (file, ...args) => new Promise((done) => spawn(process.execPath, [file, ...args], { stdio: 'inherit' }).on('exit', (code) => done(code ?? 1)));
const codes = await Promise.all([run('node_modules/typescript/bin/tsc', '--noEmit'), run('node_modules/vite/bin/vite.js', 'build')]);
process.exit(Math.max(...codes));
