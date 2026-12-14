// Vite, as the rest of the repo builds (GUI, cleaker TS). Pages + the module service worker here; the content script
// is a separate IIFE build (scripts/build.mjs) because a content script cannot be an ES module.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const GUI = path.resolve(here, '../../../packages/GUI/Typescript');
// this.gui, as an external consumer gets it: the package's own dist entry (packages/GUI/Typescript/package.json
// "exports": "." -> ./dist/this.gui.es.js). The local checkout's dist, not the npm copy installed at the workspace root
// (4.5.3), and never its src/.
const thisGui = path.join(GUI, 'dist/this.gui.es.js');
// this.gui's peer dependencies (React, MUI, emotion) and the packages it imports are installed for the GUI, not hoisted
// to the workspace root; resolve them from the GUI's own install so one React/MUI copy is bundled.
const fromGui = (id) => [path.join(GUI, 'node_modules'), path.resolve(here, '../../..')].map((d) => path.join(d, id)).find((p) => fs.existsSync(p)) ?? id;
const peers = ['react', 'react-dom', 'react/jsx-runtime', '@mui/material', '@emotion/react', '@emotion/styled', 'react-router-dom', 'this.me', 'cleaker', 'js-sha3'];

export default defineConfig({
  root: here,
  base: './',
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: {
    alias: [
      { find: /^this\.gui$/, replacement: thisGui },
      { find: /^this\.gui\/style$/, replacement: path.join(GUI, 'dist/material-symbols.css') },
      ...peers.map((p) => ({ find: new RegExp('^' + p.replace('/', '\\/') + '$'), replacement: fromGui(p) })),
      { find: /^@mui\/material\/(.*)$/, replacement: fromGui('@mui/material') + '/$1' },
    ],
    dedupe: ['react', 'react-dom', '@emotion/react', '@emotion/styled'],
  },
  build: {
    outDir: process.env.CLEAKER_EXT_OUT || path.join(here, 'dist'),
    emptyOutDir: true,
    target: 'chrome120',
    modulePreload: false,
    minify: false,
    rollupOptions: {
      input: {
        sw: path.join(here, 'src/sw.ts'),
        panel: path.join(here, 'panel.html'),
        popup: path.join(here, 'popup.html'),
        approve: path.join(here, 'approve.html'),
      },
      output: {
        entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name].js'),
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
