// node scripts/build.mjs  -> dist/ (load it unpacked from chrome://extensions)
//   CLEAKER_EXT_OUT=<dir>            output directory (tests build into a temp dir)
//   CLEAKER_EXT_TEST_HOSTS=<origins> TEST BUILD ONLY: declares these origins as host_permissions so a test can cleak
//                                    them without Chrome's permission prompt (which automation cannot click). A normal
//                                    build never has host_permissions.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.env.CLEAKER_EXT_OUT || path.join(here, 'dist'));
process.env.CLEAKER_EXT_OUT = out;

await build({ configFile: path.join(here, 'vite.config.mjs') });
await build({
  configFile: false,
  root: here,
  logLevel: 'warn',
  build: {
    outDir: out,
    emptyOutDir: false,
    target: 'chrome120',
    minify: false,
    lib: { entry: path.join(here, 'src/content.ts'), formats: ['iife'], name: 'cleakerMark', fileName: () => 'content.js' },
  },
});

const manifest = JSON.parse(fs.readFileSync(path.join(here, 'manifest.json'), 'utf8'));
const testHosts = (process.env.CLEAKER_EXT_TEST_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
if (testHosts.length) {
  manifest.name += ' (TEST BUILD)';
  manifest.host_permissions = testHosts.map((o) => new URL(o).origin + '/*');
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('cleaker extension built ->', out, testHosts.length ? '(test build: ' + testHosts.join(', ') + ')' : '');
