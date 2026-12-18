// 손 스파이크 캡처·fps 측정. node capture.mjs <url> <outDir>
import { chromium } from 'playwright'
import fs from 'node:fs'

const [url, out] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

const wait = (ms) => page.waitForTimeout(ms)
const spike = (fn, arg) => page.evaluate(([f, a]) => window.__spike[f](...a), [fn, arg])
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` })

await page.goto(`${url}?source=fake&mode=round&gesture=paper&still=1`)
await page.waitForFunction(() => window.__spike && window.__spike.stats.fps > 0, null, { timeout: 30000 })
await wait(1500)
const info = await page.evaluate(() => {
  const c = document.querySelector('canvas')
  const gl = c.getContext('webgl2')
  const ext = gl && gl.getExtension('WEBGL_debug_renderer_info')
  return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown', canvas: [c.width, c.height] }
})
console.log('INFO', JSON.stringify(info))

// 1) 판 · 보: 귀신 손이 그대로 따라 한다
await shot('1-round-paper-mirror')

// 2) 판 · 바위: 내 손은 주먹, 귀신 손은 혼자 편다 (중간·끝)
await spike('setGesture', ['rock'])
await wait(300 + 150 + 120) // 디바운스 + 손 바뀜 + 펴기 시작
await shot('2a-round-rock-opening')
await wait(900)
await shot('2b-round-rock-opened')

// 3) 판 · 가위: 두 손가락이 반쯤 펴진 채 떨리다 주먹으로
await spike('setGesture', ['paper'])
await wait(1200)
await spike('setGesture', ['scissors', 'index-middle'])
await wait(300 + 150 + 300)
await shot('3a-round-scissors-trembling')
await wait(1400)
await shot('3b-round-scissors-fist')

// 4) 대기 · 가위: 귀신 손만 멈칫(위치도 멈춤). 내 손은 계속 움직인다
await spike('setGesture', ['paper'])
await spike('setMode', ['idle'])
await spike('setMoving', [true])
await wait(1500)
await shot('4a-idle-paper-following')
await spike('setGesture', ['scissors', 'index-middle'])
await wait(1600)
await shot('4b-idle-scissors-hesitate')
await spike('setGesture', ['paper'])
await wait(1200)
await shot('4c-idle-paper-resumes')

// 5) fps: 움직이는 손, 판, 손 모양을 계속 바꾼다. 3초 예열 뒤 10초
await spike('setMode', ['round'])
const seq = [['paper'], ['rock'], ['paper'], ['scissors', 'index-middle'], ['paper'], ['scissors', 'thumb-index']]
let i = 0
const timer = setInterval(() => { spike('setGesture', seq[i++ % seq.length]).catch(() => {}) }, 1500)
await wait(3000)
const samples = []
for (let k = 0; k < 10; k++) {
  await wait(1000)
  samples.push(await page.evaluate(() => ({ ...window.__spike.stats })))
}
clearInterval(timer)
const fps = samples.map((s) => s.fps)
console.log('FPS', JSON.stringify({ samples: fps, min: Math.min(...fps), avg: Math.round(fps.reduce((a, b) => a + b, 0) / fps.length), trackHz: samples.map((s) => s.trackHz), dpr: samples[0].dpr, size: [samples[0].width, samples[0].height] }))
console.log('ERRORS', JSON.stringify(errors, null, 1))
await browser.close()
