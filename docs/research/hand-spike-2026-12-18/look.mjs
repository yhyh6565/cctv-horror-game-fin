// 귀신 손 모습 캡처: node look.mjs <base> <outDir> [poses] [views] [clip]
import { chromium } from 'playwright'
import fs from 'node:fs'
const [base, out, posesArg = 'rock,paper,scissors', viewsArg = 'front,oblique', clipArg] = process.argv.slice(2)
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
const clip = clipArg ? (([x, y, w, h]) => ({ x, y, width: w, height: h }))(clipArg.split(',').map(Number)) : undefined
for (const pose of posesArg.split(',')) for (const view of viewsArg.split(',')) {
  const gesture = pose === 'scissors' ? 'scissors' : pose
  await page.goto(`${base}?source=fake&mode=idle&gesture=${gesture}&still=1&ghostPose=${pose}&view=${view}${process.env.EXTRA ?? ""}`)
  await page.waitForFunction(() => window.__spike && window.__spike.stats.fps > 0, null, { timeout: 30000 })
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `${out}/${pose}-${view}.png`, clip })
  console.log('SHOT', `${out}/${pose}-${view}.png`)
}
console.log('ERRORS', JSON.stringify(errors.slice(0, 10), null, 1))
await browser.close()
