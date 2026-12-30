// The Worker sees the original request path, including the portfolio prefix.
// Only publish a clean Vite build, with its files nested under that prefix.
import { copyFile, mkdir, readdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const files = await readdir('dist')
const root = 'dist/ai-casualty-index'
await mkdir(root)
for (const name of files) await rename(join('dist', name), join(root, name))
await copyFile('docs/preview.png', join(root, 'preview.png'))
await copyFile('docs/price-screen-2026-12-29.csv', join(root, 'screen.csv'))
await mkdir(join(root, 'review'), { recursive: true })
await copyFile('node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2', join(root, 'review/font.woff2'))
const commit = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || 'local'
await writeFile(join(root, 'version.json'), JSON.stringify({ commit }) + '\n')
await writeFile('dist/_headers', `/ai-casualty-index/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
/ai-casualty-index/assets/*
  Cache-Control: public, max-age=31536000, immutable
/ai-casualty-index/prices.json
  Cache-Control: no-cache
/ai-casualty-index/version.json
  Cache-Control: no-store
`)
