import { chromium } from 'playwright'

export const URL = process.env.DESK_URL ?? 'http://localhost:5271/study-desk/'
export async function open(opts = {}) {
  const browser = await chromium.launch({ channel: 'chrome' })
  const ctx = await browser.newContext({ viewport: { width: 1376, height: 1032 }, deviceScaleFactor: 2, hasTouch: true, colorScheme: 'light', ...opts })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  const cdp = await ctx.newCDPSession(page)
  /** Draws with a pen: points in window coordinates, optional pressure and tilt. */
  const pen = async (pts, { force = 0.5, tiltX = 0, hold = 0, end = 0, button = 'left' } = {}) => {
    const ev = (type, [x, y], buttons, extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', button: buttons || type === 'mouseReleased' ? button : 'none', buttons, force: buttons ? force : 0, tiltX, clickCount: type === 'mouseMoved' ? 0 : 1, ...extra })
    await ev('mouseMoved', pts[0], 0)
    await ev('mousePressed', pts[0], 1)
    if (hold) await page.waitForTimeout(hold)
    for (const p of pts.slice(1)) await ev('mouseMoved', p, 1)
    if (end) await page.waitForTimeout(end)
    await ev('mouseReleased', pts.at(-1), 0)
    await page.waitForTimeout(30)
  }
  const tap = async (...pts) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts.map(([x, y], id) => ({ x, y, id })) })
    await page.waitForTimeout(60)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(120)
  }
  return { browser, ctx, page, cdp, pen, tap, errors }
}
export const wave = (x, y, w, h, n = 40) => Array.from({ length: n }, (_, i) => [x + (w * i) / n, y + Math.sin(i / 3) * h])
export const ring = (x, y, rx, ry, n = 44) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos((i / (n - 1)) * 6.4), y + ry * Math.sin((i / (n - 1)) * 6.4)])
