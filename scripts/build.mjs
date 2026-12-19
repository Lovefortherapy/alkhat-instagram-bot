// Bundles src/app.js into public/build/app.js.
//   node scripts/build.mjs          with the sample-data preview (for local files and ?demo=1)
//   node scripts/build.mjs --dist   what Netlify publishes: the preview is left out
import { build } from 'esbuild'
import { resolve } from 'node:path'

const dist = process.argv.includes('--dist')
const demoOff = {
  name: 'demo-off',
  setup(b) {
    b.onResolve({ filter: /^\.\/demo\.js$/ }, () => ({ path: resolve('src/demo-off.js') }))
  },
}

await build({
  entryPoints: ['src/app.js'],
  outfile: 'public/build/app.js',
  bundle: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  plugins: dist ? [demoOff] : [],
  banner: { js: '// Built by scripts/build.mjs from src/. Do not edit; run `npm run build`.' },
  logLevel: 'warning',
})
console.log(`Built public/build/app.js${dist ? ' (published, no sample preview)' : ' (with sample preview)'}`)
