import { defineConfig } from 'vitepress';

const base = process.env.VITEPRESS_BASE || '/Cleaker/Typescript/typedocs/';

export default defineConfig({
  title: 'Cleaker',
  description: 'Contextual namespace binding for the neurons.me stack. Resolution before direction; name before place.',
  base,
  outDir: '.',
  appearance: 'force-dark',
  // Source .md files and built .html output live side by side in this folder.
  // Never let VitePress empty outDir — that would delete the .md source on every build.
  vite: { build: { emptyOutDir: false } },
  head: [
    ['meta', { name: 'author', content: 'neurons.me' }],
    ['meta', { name: 'keywords', content: 'cleaker, namespace, me://, contextual binding, semantic mounting, monad.ai, neurons.me' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'cleaker — Documentation' }],
    ['meta', { property: 'og:description', content: 'Contextual namespace binding. Resolution before direction; name before place.' }],
    ['meta', { property: 'og:url', content: 'https://neurons-me.github.io/cleaker/npm/typedocs/' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: 'cleaker — Documentation' }],
    ['meta', { name: 'twitter:description', content: 'Contextual namespace binding. Resolution before direction; name before place.' }],
  ],
  // One canonical address per page: Pages also serves every page without ".html".
  transformHead({ pageData }) {
    const file = pageData.relativePath
    const headTags = pageData.frontmatter.head || []
    const hasOwn = headTags.some(([tag, a]) => a && (a.rel === 'canonical' || a['http-equiv'] === 'refresh'))
    if (file === '404.md' || hasOwn) return []
    const page = file.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '.html')
    return [['link', { rel: 'canonical', href: `https://neurons-me.github.io${base}${page.split('/').map(encodeURIComponent).join('/')}` }]]
  },
  themeConfig: {
    nav: [
      { text: 'Home', link: '/' },
      { text: 'The Model', link: '/The-Model' },
      { text: 'Algebra', link: '/Algebra-of-Me' },
      { text: 'Docs', link: 'https://neurons-me.github.io/Cleaker/docs/' },
      { text: 'API', link: 'https://neurons-me.github.io/Cleaker/Typescript/typedocs/api/' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Overview', link: '/' },
          { text: 'The Model', link: '/The-Model' },
          { text: 'Cleaker', link: '/Cleaker' },
          { text: 'Statuses', link: '/Statuses' },
          { text: 'Notes', link: '/Notes' },
        ],
      },
      {
        text: 'Concepts',
        items: [
          { text: 'The Algebra of .me', link: '/Algebra-of-Me' },
          { text: 'The Flat Universe', link: '/The-Flat-Universe' },
          { text: 'El Universo Es Plano (ES)', link: 'https://neurons-me.github.io/Cleaker/docs/es/El%20Universo%20Es%20Plano.html' },
          { text: 'Namespace Is Context', link: '/Namespace-Is-Context' },
          { text: 'Surface Identity Claims (design)', link: '/Surface-Identity-Claims' },
          { text: 'NRP Namespace Grammar', link: '/NRP-Namespaces' },
        ],
      },
      {
        text: 'API Reference',
        items: [
          { text: 'Overview', link: 'https://neurons-me.github.io/Cleaker/Typescript/typedocs/api/' },
        ],
      },
    ],
    socialLinks: [
      { icon: 'github', link: 'https://github.com/neurons-me/cleaker' },
    ],
  },
});
