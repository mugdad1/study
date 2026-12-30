#!/usr/bin/env node
/**
 * No-cache static server for study — the Node twin of scripts/serve.py.
 *
 * Serves the repo root with Cache-Control: no-store on every response, so the
 * browser never serves stale JS/CSS/HTML from any cache.
 *
 * Usage:  node scripts/serve.mjs [port] [--open]
 */
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { exec } from 'node:child_process'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.dirname(HERE)
const args = process.argv.slice(2)
const PORT = Number(args.find(a => /^\d+$/.test(a)) || 8081)
const OPEN = args.includes('--open')
const HOST = '127.0.0.1'

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.md': 'text/markdown',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
}

const server = http.createServer((req, res) => {
  let rel
  try {
    rel = decodeURIComponent(req.url.split('?')[0])
  } catch {
    res.writeHead(400).end('bad request')
    return
  }

  let file = path.join(ROOT, rel === '/' ? 'index.html' : rel)
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end('forbidden')
    return
  }

  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) file = path.join(file, 'index.html')
    fs.stat(file, (err2, st2) => {
      if (err2 || !st2.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found')
        return
      }
      const ext = path.extname(file).toLowerCase()
      let type = TYPES[ext] || 'application/octet-stream'
      if (type.startsWith('text/') || type === 'application/javascript' || type === 'application/json' || type === 'image/svg+xml') {
        type += '; charset=utf-8'
      }
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': st2.size,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
        Expires: '0',
      })
      fs.createReadStream(file).pipe(res)
    })
  })
})

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}/`
  console.log(`study: no-cache server → ${url}`)
  if (OPEN) {
    // Windows: `start` needs an empty title argument. Elsewhere xdg-open/open.
    const cmd = process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`
    exec(cmd, () => {})
  }
})
