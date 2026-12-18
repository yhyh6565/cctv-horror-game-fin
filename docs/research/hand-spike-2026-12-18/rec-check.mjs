// 녹화 저장 점검: 가짜 카메라, 버튼으로 시작 → Space·버튼으로 자세 넘김 → R 키로 끝 → 저장 경로 확인
import { chromium } from 'playwright'
import fs from 'node:fs'
const [url, out] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ headless: false,
  executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1255/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
  args: ['--use-angle=metal', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] })
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2, permissions: ['camera'] })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(e.message))
let downloads = 0
page.on('download', () => downloads++)
try {
  await page.goto(url)
  await page.waitForFunction(() => document.body.innerText.includes('웹캠 ·'), null, { timeout: 60000 })
  await page.getByRole('button', { name: /녹화 시작/ }).click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${out}/1-started.png` })
  await page.keyboard.press('Space')
  await page.waitForTimeout(1200)
  await page.getByRole('button', { name: /다음 자세/ }).click()
  await page.waitForTimeout(1200)
  await page.keyboard.press('Space')
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${out}/2-step3.png` })
  await page.keyboard.press('r')
  await page.waitForFunction(() => document.body.innerText.includes('저장됨') || document.body.innerText.includes('저장 문제'), null, { timeout: 15000 })
  await page.screenshot({ path: `${out}/3-saved.png` })
  const text = await page.evaluate(() => document.body.innerText)
  const m = text.match(/저장됨\s*\n?\s*(\S+\.json)/)
  console.log('SAVED', m?.[1] ?? text.slice(0, 400), 'downloads', downloads)
  // R 키로도 시작되나
  await page.keyboard.press('r')
  await page.waitForTimeout(800)
  console.log('R-START', (await page.evaluate(() => document.body.innerText)).includes('녹화 중'))
  await page.keyboard.press('r')
  await page.waitForFunction(() => document.body.innerText.includes('저장됨'), null, { timeout: 15000 })
} finally {
  console.log('ERRORS', JSON.stringify(errors))
  await browser.close()
}
