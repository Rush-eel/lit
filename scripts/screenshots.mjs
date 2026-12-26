// Screenshots every page of a running lit: desktop and phone, light and dark.
// Usage: LIT_PASSWORD=... node scripts/screenshots.mjs [base-url] [out-dir] [page,page]
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const [base = 'http://localhost:5173', out = 'docs/screenshots', only] = process.argv.slice(2)
const lastMonday = new Date()
lastMonday.setDate(lastMonday.getDate() - ((lastMonday.getDay() + 6) % 7) - 7)
const recap = `/recap/${lastMonday.toLocaleDateString('en-CA')}`
const pages = { home: '/', today: '/today', play: '/play', week: '/week', calendar: '/calendar', journal: '/journal', progress: '/progress', journey: '/progress?tab=journey', recap, roadmap: '/roadmap', settings: '/settings', sat: '/sat', 'sat-plan': '/sat/plan', 'sat-math': '/sat/math', 'sat-tests': '/sat/tests', 'sat-mistakes': '/sat/mistakes' }
const views = {
  desktop: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' }) // the installed Chrome, so no browser download

async function shoot(view, colorScheme) {
  const context = await browser.newContext({ ...views[view], colorScheme, deviceScaleFactor: 2, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const name = (p) => `${out}/${p}-${view}${colorScheme === 'dark' ? '-dark' : ''}.png`
  page.on('pageerror', (e) => console.error(`[${view} ${colorScheme}] ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && console.error(`[${view} ${colorScheme}] ${m.text()}`))
  await page.goto(base)
  await page.getByLabel('Password').waitFor()
  if (!only) await page.screenshot({ path: name('login') })
  await page.getByLabel('Password').fill(process.env.LIT_PASSWORD ?? '')
  await page.getByRole('button', { name: 'Log in' }).click()
  await page.getByRole('navigation', { name: 'Main' }).waitFor()
  for (const [p, path] of Object.entries(pages)) {
    if (only && !only.split(',').includes(p)) continue
    await page.goto(base + path)
    await page.waitForLoadState('networkidle')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    if (overflow > 0) console.error(`[${view}] ${p} scrolls sideways by ${overflow}px`)
    // Grow the window to the page so fixed bars land at the bottom, not mid-page.
    const { width, height } = views[view].viewport
    const full = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.setViewportSize({ width, height: Math.max(height, full) })
    await page.screenshot({ path: name(p) })
    await page.setViewportSize({ width, height })
  }
  await context.close()
}

await Promise.all([shoot('desktop', 'light'), shoot('desktop', 'dark'), shoot('phone', 'light'), shoot('phone', 'dark')])
await browser.close()
