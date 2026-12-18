// 합성 손 사진 36장을 두 인식기(공식 Gesture Recognizer, 구 Hands)에 넣고 규칙 판정과 함께 기록한다.
import { chromium } from 'playwright'
import fs from 'node:fs'
const [url, imgDir, outJson] = process.argv.slice(2)
const files = fs.readdirSync(imgDir).filter((f) => f.endsWith('.png')).sort()
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--use-angle=metal', '--enable-gpu'],
})
const page = await browser.newPage()
page.on('pageerror', (e) => console.log('pageerror', e.message))
await page.route('**/__synth/*', (r) => r.fulfill({ path: `${imgDir}/${decodeURIComponent(r.request().url().split('/').pop())}`, contentType: 'image/png' }))
await page.goto(url)
await page.waitForTimeout(2000)
const res = await page.evaluate(async (files) => {
  const tv = await import('/node_modules/.vite/deps/@mediapipe_tasks-vision.js')
  const hm = await import('/node_modules/.vite/deps/@mediapipe_hands.js')
  const lm = await import('/src/spikes/hand/landmarks.ts')
  const cfg = await import('/src/spikes/hand/config.ts')
  const fs = await tv.FilesetResolver.forVisionTasks(cfg.TASKS_VISION_WASM_URL)
  const gr = await tv.GestureRecognizer.createFromOptions(fs, {
    baseOptions: { modelAssetPath: cfg.GESTURE_RECOGNIZER_MODEL_URL, delegate: 'GPU' }, runningMode: 'IMAGE', numHands: 1,
    minHandDetectionConfidence: 0.5,
  })
  const Hands = hm.Hands ?? hm.default?.Hands ?? window.Hands ?? hm.default
  if (typeof Hands !== 'function') throw new Error('keys ' + Object.keys(hm).join(',') + ' / ' + Object.keys(hm.default ?? {}).join(','))
  const h = new Hands({ locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${f}` })
  h.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5, staticImageMode: true })
  let last = null
  h.onResults((r) => { last = r })
  const out = []
  for (const f of files) {
    const img = new Image()
    img.src = `/__synth/${f}`
    await img.decode()
    const r = gr.recognize(img)
    const g = r.landmarks[0]
    last = null
    await h.send({ image: img })
    const hl = last?.multiHandLandmarks?.[0]
    const hw = last?.multiHandWorldLandmarks?.[0]
    const d = (x, a) => (x ? lm.classifyDetail(x, a) : null)
    out.push({
      file: f,
      gr: { found: !!g, engine: r.gestures[0]?.[0] ? [r.gestures[0][0].categoryName, +r.gestures[0][0].score.toFixed(2)] : null,
        rule: d(g, 640 / 480), ruleWorld: d(r.worldLandmarks[0], 1), landmarks: g, world: r.worldLandmarks[0] },
      hands: { found: !!hl, rule: d(hl, 640 / 480), ruleWorld: d(hw, 1), landmarks: hl, world: hw },
    })
  }
  return out
}, files)
fs.writeFileSync(outJson, JSON.stringify(res))
const want = { rock: 'rock', paper: 'paper', 'scissors-im': 'scissors', 'scissors-ti': 'scissors' }
const kind = { 'scissors-im': 'index-middle', 'scissors-ti': 'thumb-index' }
const emap = { Closed_Fist: 'rock', Open_Palm: 'paper', Victory: 'scissors' }
for (const r of res) {
  const [p, v, roll] = r.file.replace('.png', '').split('_')
  const ok = (d) => (d ? (d.gesture === want[p] && (!kind[p] || d.scissors === kind[p]) ? 'O' : `x(${d.gesture}${d.scissors ? '/' + d.scissors : ''})`) : '놓침')
  const s = (d) => (d ? Object.values(d.sums).map((x) => Math.round(x)).join(',') + ' t' + d.thumbRatio.toFixed(2) : '')
  console.log([p, v, roll, 'GR:', r.gr.engine?.join(' ') ?? '놓침', '| GR점 규칙', ok(r.gr.rule), s(r.gr.rule), '| GR 3D', ok(r.gr.ruleWorld), s(r.gr.ruleWorld), '| Hands 규칙', ok(r.hands.rule), s(r.hands.rule), '| Hands 3D', ok(r.hands.ruleWorld)].join(' '))
}
await browser.close()
