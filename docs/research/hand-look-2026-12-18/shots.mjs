// 귀신 손 모습 캡처(YEO-2711): node shots.mjs <base> <outDir> [name=query ...]
// 화면 배율 2 · 1920×1080, 창 모드 Chromium(--use-angle=metal). 가짜 손 · 멈춤 · 홀로그램 숨김 · 유리 너머 그대로.
// 각 인자: 이름=추가 쿼리(예: paper=ghostPose=paper&view=front-hand&zoom=2.3)
import { chromium } from 'playwright'
import fs from 'node:fs'
const [base, out, ...shots] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })).newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
for (const s of shots) {
  const [name, q] = [s.slice(0, s.indexOf('=')), s.slice(s.indexOf('=') + 1)]
  const gesture = /ghostPose=(\w+)/.exec(q)?.[1] ?? 'paper'
  await page.goto(`${base}?source=fake&mode=idle&gesture=${gesture}&still=1&holo=0&${q}`)
  await page.waitForFunction(() => window.__spike && window.__spike.stats.fps > 0, null, { timeout: 30000 })
  await page.waitForTimeout(1800)
  // 디버그 글자판은 숨긴다(손만 본다)
  await page.addStyleTag({ content: 'body div[style*="position: absolute"]{display:none!important}' })
  await page.screenshot({ path: `${out}/${name}.png` })
  console.log('SHOT', `${out}/${name}.png`)
}
console.log('ERRORS', JSON.stringify(errors.slice(0, 10), null, 1))
await browser.close()
