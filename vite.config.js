import { defineConfig } from 'vite'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

// Keep the daily snapshot current while either local server is running.
// The static build is also usable without Python or a connection to Yahoo.
function marketData(server) {
  let running = false
  function check() {
    if (running) return
    running = true
    execFile('python3', ['scripts/refresh_prices.py', '--if-due'], (error, _, stderr) => {
      running = false
      if (error) console.warn('Keeping the last available closes.', stderr || error.message)
    })
  }
  check()
  const timer = setInterval(check, 60 * 60 * 1000)
  server.httpServer?.once('close', () => clearInterval(timer))

  server.middlewares.use('/prices.json', async (req, res, next) => {
    try {
      const data = await readFile('public/prices.json')
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-cache')
      res.setHeader('Vary', 'Accept-Encoding')
      if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        res.setHeader('Content-Encoding', 'gzip')
        res.end(gzipSync(data, { level: 3 }))
      } else res.end(data)
    } catch (error) {
      next(error)
    }
  })
}

export default defineConfig({
  plugins: [{ name: 'market-data', configureServer: marketData, configurePreviewServer: marketData }],
})
