// 웹캠 경로 점검: 가짜 카메라(또는 y4m 파일)로 인식기 로딩·판정 근거 표시·안내 녹화·fps.
// node webcam-check.mjs <url> <outDir> [y4m] [record=1]
import { chromium } from 'playwright'
import fs from 'node:fs'

const [url, out, y4m, record] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
if (y4m) args.push(`--use-file-for-fake-video-capture=${y4m}`)
const browser = await chromium.launch({
  headless: false,
  executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args,
})
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, acceptDownloads: true, permissions: ['camera'] })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`) })
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
const wait = (ms) => page.waitForTimeout(ms)
try {
  await page.goto(url)
  await page.waitForFunction(() => document.body.innerText.includes('웹캠 ·') || document.body.innerText.includes('웹캠 실패'), null, { timeout: 60000 })
  await wait(4000)
  const samples = []
  for (let i = 0; i < 5; i++) { await wait(1000); samples.push(await page.evaluate(() => ({ ...window.__spike.stats }))) }
  console.log('STATS', JSON.stringify(samples))
  await page.screenshot({ path: `${out}/webcam-debug.png` })
  if (record) {
    await page.keyboard.press('r')
    await wait(3500)
    await page.screenshot({ path: `${out}/webcam-recording.png` })
    const dl = await page.waitForEvent('download', { timeout: 90000 })
    const p = `${out}/${dl.suggestedFilename()}`
    await dl.saveAs(p)
    console.log('CLIP', p)
    await wait(500)
    await page.screenshot({ path: `${out}/webcam-saved.png` })
  }
} finally {
  console.log('ERRORS', JSON.stringify(errors, null, 1))
  await browser.close()
}
