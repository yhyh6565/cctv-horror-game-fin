// fps만: node fps.mjs <url>  (가짜 손, 판, 손 모양을 1.5초마다 바꾼다. 3초 예열 뒤 10초)
import { chromium } from 'playwright'
const [url] = process.argv.slice(2)
const browser = await chromium.launch({ headless: false,
  executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.env.UNCAP ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])] })
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })).newPage()
await page.goto(url)
await page.waitForFunction(() => window.__spike && window.__spike.stats.fps > 0, null, { timeout: 30000 })
const seq = [['paper'], ['rock'], ['paper'], ['scissors', 'index-middle'], ['paper'], ['scissors', 'thumb-index']]
let i = 0
const timer = setInterval(() => { page.evaluate((a) => window.__spike.setGesture(...a), seq[i++ % seq.length]).catch(() => {}) }, 1500)
await page.waitForTimeout(3000)
const fps = []
for (let k = 0; k < 10; k++) { await page.waitForTimeout(1000); fps.push(await page.evaluate(() => window.__spike.stats.fps)) }
clearInterval(timer)
console.log('FPS', JSON.stringify({ samples: fps, min: Math.min(...fps), avg: Math.round(fps.reduce((a, b) => a + b, 0) / fps.length) }))
await browser.close()
