// 손 스파이크 녹화 평가 (YEO-2701): node scripts/hand-eval.mjs <녹화.json> [--timeline]
// 방법별(지금 규칙 · 실제 3D 좌표 규칙 · 공식 Gesture Recognizer) 바위·보·가위 인식률을 마크다운 표로 찍는다.
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const path = process.argv[2]
const showTimeline = process.argv.includes('--timeline')
if (!path) {
  console.error('쓰는 법: node scripts/hand-eval.mjs <녹화.json>')
  process.exit(1)
}
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { report, timeline, METHODS } = await server.ssrLoadModule('/src/spikes/hand/evalClip.ts')
  const clip = JSON.parse(readFileSync(path, 'utf8'))
  console.log(`녹화 ${path} · 인식기 ${clip.engine} · 프레임 ${clip.frames.length}\n\n${report(clip)}`)
  if (showTimeline) {
    for (const [name, m] of Object.entries(METHODS)) console.log(`\n### 흐름 · ${name}\n\n${timeline(clip, m).join('\n')}`)
  }
} finally {
  await server.close()
}
