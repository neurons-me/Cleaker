// A DISPOSABLE TS monad for the e2e test: its own temp state, a free port, no netget, killed by the test.
// Run by tests/e2e/monad.e2e.test.mjs as: node --import tsx --import <dev-env/me-loader.mjs> disposableMonad.mts
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.env.E2E_ROOT || 'e2e.local';
const BASE = process.env.E2E_BASE;
if (!BASE || !BASE.includes('cleaker-ext-e2e-')) throw new Error('refusing: E2E_BASE must be the test temp dir');
const MONAD_SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../../monad/Typescript/src');
for (const d of ['monad', 'home']) fs.mkdirSync(path.join(BASE, d), { recursive: true });

const { createMonadApp } = await import(pathToFileURL(path.join(MONAD_SRC, 'index.ts')).href);
const app: any = await createMonadApp({
  cwd: path.join(BASE, 'monad'),
  seed: 'disposable-e2e-seed-' + process.pid,
  namespace: ROOT,
  stateDir: path.join(BASE, 'monad', 'me-state'),
  claimDir: path.join(BASE, 'monad', 'claims'),
  selfConfigPath: path.join(BASE, 'monad', 'self.json'),
  logger: false,
});
const server = await new Promise<any>((resolve, reject) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); s.once('error', reject); });
console.log('READY http://127.0.0.1:' + server.address().port);
process.on('SIGTERM', () => server.close(() => process.exit(0)));
