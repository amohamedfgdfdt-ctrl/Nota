// Builds the app with esbuild + Tailwind. `--serve` previews dist/; `--single` makes one self-contained file.
import * as esbuild from 'esbuild'
import { compile } from 'tailwindcss'
import { readFile, writeFile, readdir, mkdir, cp, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join, dirname, extname, normalize } from 'node:path'

const single = process.argv.includes('--single')
const rawBasePath = process.env.BASE_PATH ?? '/'
const basePath = '/' + rawBasePath.split('/').filter(Boolean).join('/') + (rawBasePath === '/' ? '' : '/')
const assetPath = (path) => `${basePath}${path.replace(/^\//, '')}`
const require = createRequire(import.meta.url)
if (existsSync('.env')) process.loadEnvFile('.env')
const url = single ? '' : process.env.SUPABASE_URL ?? ''
const key = single ? '' : process.env.SUPABASE_ANON_KEY ?? ''
const appUrl = (process.env.APP_URL ?? 'https://amohamedfgdfdt-ctrl.github.io/Nota/').replace(/\/?$/, '/')
if (key.startsWith('sb_secret_') || (key.split('.')[1] && atob(key.split('.')[1]).includes('service_role')))
  throw new Error('SUPABASE_ANON_KEY holds a secret key. Use the anon (public) key.')

const files = async (dir) => (await readdir(dir, { withFileTypes: true, recursive: true }))
  .filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))

async function css() {
  const compiler = await compile(await readFile('src/styles.css', 'utf8'), {
    base: process.cwd(),
    loadStylesheet: async (id, base) => {
      const path = require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id)
      return { path, base: dirname(path) || base, content: await readFile(path, 'utf8') }
    },
  })
  const source = (await Promise.all((await files('src')).filter((f) => f.endsWith('.tsx')).map((f) => readFile(f, 'utf8')))).join('\n')
  return compiler.build([...new Set(source.split(/[\s"'`{}]+/))])
}

await rm('dist', { recursive: true, force: true })
await mkdir('dist', { recursive: true })
const out = await esbuild.build({
  entryPoints: ['src/main.tsx'], bundle: true, minify: true, format: 'iife', write: false, jsx: 'automatic',
  define: {
    'process.env.NODE_ENV': '"production"', __SUPABASE_URL__: JSON.stringify(url),
    __SUPABASE_ANON_KEY__: JSON.stringify(key), __HASH_ROUTING__: String(single || process.env.HASH_ROUTING === 'true'), __APP_URL__: JSON.stringify(appUrl),
  },
})
const js = out.outputFiles[0].text
let style = await css()

const fonts = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600&display=swap'
const head = (extra) => `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#064E3B"><meta name="referrer" content="no-referrer">
<title>NOTA: Every Asset Has a Record</title>
<meta name="description" content="A permanent digital identity and history for physical assets.">
<meta property="og:type" content="website"><meta property="og:site_name" content="NOTA">
<meta property="og:title" content="NOTA — Every Asset Has a Record">
<meta property="og:description" content="A permanent digital identity and verified service history for physical assets.">
<meta property="og:url" content="${appUrl}">
<meta property="og:image" content="${appUrl}brand/icon-512.png"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512">
<meta property="og:image" content="${appUrl}brand/og-image.svg"><meta property="og:image:type" content="image/svg+xml"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="NOTA — Every Asset Has a Record">
<meta name="twitter:description" content="A permanent digital identity and verified service history for physical assets.">
<meta name="twitter:image" content="${appUrl}brand/icon-512.png">
<link rel="stylesheet" href="${fonts}">${extra}</head><body><div id="root"></div>`

if (single) {
  for (const w of [400, 600]) {
    const data = (await readFile(`public/fonts/inter-${w}.woff`)).toString('base64')
    style = style.replace(`url("/fonts/inter-${w}.woff")`, `url(data:font/woff;base64,${data})`)
  }
  await writeFile('dist/nota-preview.html', `${head(`<style>${style}</style>`)}<script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`)
} else {
  await cp('public', 'dist', { recursive: true })
  const connect = url ? new URL(url).origin : "'none'"
  const images = url ? `'self' data: ${new URL(url).origin}` : "'self' data:"
  const csp = `default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src ${images}; connect-src ${connect}; base-uri 'none'; form-action 'self'`
  await writeFile('dist/app.css', style)
  await writeFile('dist/app.js', js)
  await writeFile('dist/index.html', `${head(`<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="icon" href="${assetPath('/brand/favicon.svg')}" type="image/svg+xml"><link rel="apple-touch-icon" href="${assetPath('/brand/icon-180.png')}">
<link rel="manifest" href="${assetPath('/manifest.webmanifest')}"><link rel="stylesheet" href="${assetPath('/app.css')}">`)}<script src="${assetPath('/app.js')}"></script></body></html>`)
  // Single-page app: unknown paths must serve index.html (Netlify / Cloudflare Pages syntax).
  await writeFile('dist/_redirects', '/* /index.html 200\n')
}
console.log('built', single ? 'dist/nota-preview.html' : 'dist/', url ? '' : '(no Supabase configured)')

if (process.argv.includes('--serve')) {
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json' }
  createServer(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://x').pathname)
    const file = extname(path) ? join('dist', path) : 'dist/index.html'
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'text/html; charset=utf-8' }).end(body)
    } catch { res.writeHead(404).end('Not found') }
  }).listen(5173, () => console.log('http://localhost:5173'))
}
