import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** 손 스파이크 녹화 저장 폴더(git 제외). 연희 녹화를 브라우저 내려받기 대신 repo 안에 둔다(YEO-2701) */
const HAND_CLIP_DIR = 'recordings/hand'
const HAND_CLIP_MAX_BYTES = 30 * 1024 * 1024

/** dev 서버 전용: POST /__spike/hand-clip?engine=<이름> 본문(JSON)을 HAND_CLIP_DIR에 저장하고 경로를 돌려준다 */
function handClipSaver(): Plugin {
  return {
    name: 'spike-hand-clip-saver',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__spike/hand-clip', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end()
        }
        const chunks: Buffer[] = []
        let size = 0
        req.on('data', (c: Buffer) => {
          size += c.length
          if (size <= HAND_CLIP_MAX_BYTES) chunks.push(c)
        })
        req.on('end', () => {
          try {
            if (size > HAND_CLIP_MAX_BYTES) throw new Error('너무 큼')
            const body = Buffer.concat(chunks).toString('utf8')
            const clip = JSON.parse(body) as { engine?: unknown }
            const engine = String(clip.engine ?? 'unknown').replace(/[^a-z0-9-]/gi, '')
            const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
            const rel = `${HAND_CLIP_DIR}/hand-clip-${stamp}-${engine}.json`
            const abs = resolve(server.config.root, rel)
            mkdirSync(resolve(server.config.root, HAND_CLIP_DIR), { recursive: true })
            writeFileSync(abs, body)
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ path: rel, absolute: abs }))
          } catch (e) {
            res.statusCode = 400
            res.end(JSON.stringify({ error: (e as Error).message }))
          }
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), handClipSaver()],
})
