// Walks through the whole app in Chrome with a simulated Pencil. Needs `npx vite --port 5271` running.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { open, ring, URL, wave } from './lib.mjs'

const only = process.argv[2]
const NOW = new Date('2027-01-13T19:34:00')
const at = (s) => new Date(s).getTime()
const plan = {
  title: 'Test plan', months: [{ t: 'Start', from: 1, to: 1 }, { t: 'Next', from: 2, to: 3 }], weeks: { 1: { t: 'One' }, 2: { t: 'Two' }, 3: { t: 'Three' } },
  lessons: {
    a: { w: 1, o: 1, t: 'Late class', k: 'course', m: 60, by: 'A. Teacher', url: 'https://example.com/a' },
    b: { w: 2, o: 1, t: 'Class B', k: 'course', m: 600, by: 'B. Teacher', url: 'https://example.com/b' },
    c: { w: 2, o: 2, t: 'Build C', k: 'build', m: 600 }, d: { w: 3, o: 1, t: 'Class D', k: 'course', m: 60 },
  },
  gates: { g1: { t: 'Gate one', w: 2 } }, checks: { c1: { g: 'List', t: 'Point one' } },
}
const seed = { plan, settings: { start: '2027-01-04' }, log: { sessions: { s1: { l: 'b', s: at('2027-01-13T07:00'), e: at('2027-01-13T07:45') } } } }
const tests = {
  async 'typing continues every kind of list'({ page }) {
    await page.goto(`${URL}#/note/f-one`)
    await page.click('.prose')
    const type = async (t, enters = 1) => { await page.keyboard.type(t); for (let i = 0; i < enters; i++) await page.keyboard.press('Enter') }
    await type('# Title'); await type('1. one'); await type('two'); await page.keyboard.press('Tab'); await type('sub', 3)
    await type('- dot'); await type('dot two', 2); await type('> quoted', 2); await type('[ ] do this'); await type('and this', 2); await type('a) letter'); await type('next', 2); await type('plain', 0)
    const html = await page.evaluate(() => note.ed.getHTML().replace(/ (data-id|id)="[^"]*"/g, ''))
    assert.equal((html.match(/<li/g) ?? []).length, 9, html)
    assert.match(html, /<h1/); assert.match(html, /<blockquote/); assert.match(html, /type="a"/); assert.match(html, /<p[^>]*>plain<\/p>/)
  },
  async 'the Pencil draws, and ink stays with its paragraph'({ page, pen, tap, n, tool }) {
    await page.goto(`${URL}#/note/f-two`)
    await page.click('.prose')
    await page.keyboard.type('First paragraph'); await page.keyboard.press('Enter'); await page.keyboard.type('Second paragraph')
    const { x: X, y: Y } = await page.locator('.paper').boundingBox()
    await pen(wave(X + 70, Y + 120, 220, 2))
    assert.equal(await n(), 1)
    const ay = () => page.evaluate(() => note.pad.layer.items[0].ay)
    const was = await ay()
    await page.evaluate(() => note.ed.commands.insertContentAt(0, '<p>On top</p><p>Another</p>')); await page.waitForTimeout(200)
    assert.ok((await ay()) - was > 40, 'ink moves down with the text')
    await pen([[X + 400, Y + 300], [X + 400, Y + 300]], { hold: 600 })
    assert.ok(await page.locator('.tipset').isVisible(), 'holding still opens the tools'); assert.equal(await n(), 1)
    await pen([[X + 500, Y + 700], [X + 510, Y + 705]])
    assert.equal(await page.locator('.tipset').count(), 0); assert.equal(await n(), 1)
    for (const i of [0, 1, 2]) await pen(wave(X + 100, Y + 400 + i * 50, 400, 3))
    await tool("choose('eraser')"); await pen([380, 390, 400, 410].map((y) => [X + 300, Y + y])); assert.equal(await n(), 5, 'pixel eraser cuts a line in two')
    await tool('whole.value = true'); await pen([440, 450, 455].map((y) => [X + 200, Y + y])); assert.equal(await n(), 4, 'object eraser removes a whole line')
    await page.waitForTimeout(700)
    await tap([X + 300, Y + 600], [X + 360, Y + 600]); assert.equal(await n(), 5, 'two finger tap undoes')
    await tap([X + 300, Y + 600], [X + 360, Y + 600], [X + 420, Y + 600]); assert.equal(await n(), 4, 'three finger tap redoes')
    await tool("choose('lasso')"); await pen(ring(X + 200, Y + 400, 160, 30)); assert.equal(await page.evaluate(() => note.pad.sel.value?.items.length), 1)
    await page.getByRole('button', { name: 'Duplicate' }).click(); assert.equal(await n(), 5)
    await page.locator('.picked-menu button').last().click(); assert.equal(await n(), 4)
    await tool("choose('pen')"); await pen(ring(X + 400, Y + 650, 90, 45), { end: 800 }); assert.equal(await n(), 5)
    await tool('ruler.value = { x: 410, y: 500, a: 0 }'); await page.waitForTimeout(80)
    const r = await page.locator('.ruler-tool').boundingBox()
    await pen(wave(r.x + 200, r.y - 4, 200, 3)); assert.equal(await n(), 6)
    const flat = await page.evaluate(() => { const b = note.pad.layer.items.at(-1).box; return b[3] - b[1] })
    assert.ok(flat < 8, `line along the ruler is straight, height ${flat}`)
    await pen(wave(r.x + 200, r.y + r.height / 2, 120, 2)); assert.equal(await n(), 7, 'the Pencil also works on top of the ruler')
    await tool('ruler.value = null; m.inkOn.value = false')
    await page.waitForTimeout(800); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(300)
    await tap([X + 150, Y + 70]); await page.waitForTimeout(200); assert.ok(await page.evaluate(() => note.ed.isFocused), 'a finger tap goes to the text')
    await page.keyboard.type('XYZ'); await page.waitForTimeout(1500); await page.reload(); await page.waitForSelector('.prose'); await page.waitForTimeout(500)
    assert.equal(await n(), 7, 'drawings survive a reload'); assert.match(await page.evaluate(() => note.ed.getText()), /XYZ/)
  },
  async 'every drawing tool leaves a mark'({ page, pen, n, tool }) {
    await page.goto(`${URL}#/note/f-tools`); await page.waitForSelector('.prose')
    const { x, y } = await page.locator('.paper').boundingBox()
    for (const [i, t] of ['pen', 'fountain', 'mono', 'marker', 'pencil', 'crayon', 'water'].entries()) { await tool(`choose('${t}')`); await pen(wave(x + 80, y + 100 + i * 60, 400, 12)) }
    assert.equal(await n(), 7)
  },
  async 'today: bars, start, pause, finish, undo'({ page, doc }) {
    await page.goto(`${URL}#/today`)
    const bar = (name) => page.getByRole('progressbar', { name }).getAttribute('aria-valuetext')
    assert.equal(await bar('This hour'), '0 of 60 min'); assert.equal(await bar('Today'), '45 min of 3 h 40'); assert.equal(await bar('Whole plan'), '0 of 22 h done')
    assert.ok(await page.getByText('Catch up').isVisible())
    const row = page.locator('.work', { hasText: 'Build C' }).first()
    await row.getByRole('button', { name: 'Start' }).click()
    await page.clock.setFixedTime(new Date(NOW.getTime() + 20 * 60e3)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.waitForTimeout(100); assert.equal(await bar('This hour'), '20 of 60 min')
    await row.getByRole('button', { name: /^Pause/ }).click(); assert.equal(Object.keys((await doc('log')).sessions).length, 2)
    await page.locator('.work', { hasText: 'Late class' }).getByRole('checkbox').click()
    await page.getByLabel('One new thing you learned').fill('Tests catch mistakes'); await page.getByRole('radio', { name: 'Shaky' }).click(); await page.getByRole('button', { name: 'Mark done' }).click()
    assert.ok(await page.getByRole('heading', { name: 'Start finished' }).isVisible(), 'party for a finished month')
    await page.screenshot({ path: 'test-results/party.png' })
    await page.getByRole('button', { name: 'Keep going' }).click()
    const p = await doc('plan'); assert.ok(p.lessons.a.done); assert.equal(p.lessons.a.conf, 1)
    assert.equal(Object.values((await doc('brain')).things)[0].t, 'Tests catch mistakes'); assert.equal(await bar('Whole plan'), '1 of 22 h done')
    await page.getByRole('button', { name: 'Log time' }).click(); await page.getByLabel('From').fill('10:00'); await page.getByRole('spinbutton', { name: 'Minutes' }).fill('30'); await page.getByRole('button', { name: 'Add', exact: true }).click()
    assert.equal(await bar('Today'), '1 h 35 of 3 h 40')
  },
  async 'today before the plan starts'({ page }) {
    await page.clock.setFixedTime(new Date('2026-12-30T13:00:00'))
    await page.goto(`${URL}#/today`)
    assert.ok(await page.getByText('Your plan starts on').isVisible()); assert.ok(await page.getByText('Nothing is planned before the start date').isVisible()); assert.equal(await page.getByText('Free block').count(), 0)
  },
  async 'break blacks out the screen, survives a reload, and work goes on after it'({ page, doc }) {
    await page.goto(`${URL}#/today`)
    await page.locator('.work', { hasText: 'Build C' }).first().getByRole('button', { name: 'Start' }).click()
    await page.clock.setFixedTime(new Date(NOW.getTime() + 5 * 60e3))
    await page.getByRole('button', { name: 'Break of 10 minutes' }).click()
    assert.equal(await page.getByRole('timer').textContent(), '10:00'); assert.equal((await doc('log')).live, undefined, 'studying is paused')
    const box = await page.locator('.black').boundingBox(); assert.deepEqual([box.width, box.height], [1376, 1032])
    await page.keyboard.press('Escape'); assert.ok(await page.getByRole('timer').isVisible(), 'Escape does not end it')
    await page.screenshot({ path: 'test-results/break.png' })
    await page.reload(); assert.ok(await page.getByRole('timer').isVisible())
    await page.getByRole('button', { name: 'Add 5 minutes' }).click(); await page.waitForTimeout(80); assert.equal(await page.getByRole('timer').textContent(), '15:00')
    await page.clock.setFixedTime(new Date(NOW.getTime() + 21 * 60e3)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.locator('.black').getByRole('button', { name: 'Continue' }).click(); assert.equal(await page.locator('.black').count(), 0); assert.equal((await doc('log')).live.l, 'c')
  },
  async 'plan: add, move, edit, remove, gates'({ page, doc }) {
    await page.goto(`${URL}#/plan`)
    await page.getByRole('button', { name: 'Add lesson, lecturer or link' }).click()
    await page.getByLabel('Title').fill('My own class'); await page.getByLabel('Lecturer or source').fill('Someone'); await page.getByPlaceholder('https://').fill('javascript:alert(1)')
    assert.ok(await page.getByRole('button', { name: 'Add lesson', exact: true }).isDisabled(), 'only web links')
    await page.getByPlaceholder('https://').fill('https://example.com/x'); await page.getByRole('button', { name: 'Add lesson', exact: true }).click()
    const order = async () => Object.values((await doc('plan')).lessons).filter((l) => l.w === 2).sort((a, b) => a.o - b.o).map((l) => l.t)
    assert.deepEqual(await order(), ['Class B', 'Build C', 'My own class'])
    await page.locator('.work', { hasText: 'My own class' }).getByRole('button', { name: 'Move up' }).click(); assert.deepEqual(await order(), ['Class B', 'My own class', 'Build C'])
    await page.getByRole('button', { name: 'Edit My own class' }).click(); await page.getByRole('button', { name: 'Remove' }).click(); assert.equal((await order()).length, 2)
    await page.getByRole('button', { name: 'Undo' }).click(); assert.equal((await order()).length, 3)
    await page.getByRole('checkbox', { name: 'Passed: Gate one' }).click(); assert.ok(await page.getByRole('heading', { name: 'Gate passed' }).isVisible())
  },
  async 'brain: add, connect by dragging, explain, tidy, remove and undo'({ page, doc, pen }) {
    await page.goto(`${URL}#/brain`)
    const add = async (t) => { await page.getByLabel('Something new you learned').fill(t); await page.getByRole('button', { name: 'Add', exact: true }).click() }
    await add('Webhooks are requests'); await add('A webhook needs a signature'); await add('Rows have keys')
    await page.getByRole('button', { name: 'Show the whole map' }).click()
    const mid = async (t) => { const b = await page.locator('.thing', { hasText: t }).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
    await page.mouse.click(...await mid('Webhooks are')); const g = await page.locator('.ropeend').boundingBox()
    await pen([[g.x + 10, g.y + 10], [g.x + 40, g.y + 30], await mid('Rows have')]); await page.waitForTimeout(80)
    let b = await doc('brain'); assert.equal(Object.keys(b.ties).length, 1)
    await page.getByLabel('How are they connected?').fill('both carry data'); await page.keyboard.press('Tab'); assert.equal(Object.values((await doc('brain')).ties)[0].w, 'both carry data')
    await page.getByRole('button', { name: 'Close' }).click(); assert.ok(await page.getByText('Both mention webhook').isVisible())
    await page.locator('.idea').getByRole('button', { name: 'Connect' }).click(); assert.equal(Object.keys((await doc('brain')).ties).length, 2)
    const [x, y] = await mid('Rows have'); const was = Object.values((await doc('brain')).things).find((t) => t.t.startsWith('Rows'))
    await pen([[x, y], [x + 20, y + 30], [x + 60, y + 90]]); await page.waitForTimeout(80); const now = Object.values((await doc('brain')).things).find((t) => t.t.startsWith('Rows')); assert.ok(now.y > was.y + 40, 'dragging moves it')
    await page.getByRole('button', { name: 'Tidy the map' }).click(); await page.waitForTimeout(100)
    await page.mouse.click(...await mid('Rows have')); await page.getByRole('button', { name: 'Remove' }).click(); b = await doc('brain'); assert.equal(Object.keys(b.things).length, 2); assert.equal(Object.keys(b.ties).length, 1)
    await page.getByRole('button', { name: 'Undo' }).click(); b = await doc('brain'); assert.equal(Object.keys(b.things).length, 3); assert.equal(Object.keys(b.ties).length, 2)
  },
  async 'from a note: to the Brain map and to a recall card'({ page, doc }) {
    await page.goto(`${URL}#/note/l-b`); await page.click('.prose'); await page.keyboard.type('Status 429 means wait'); await page.keyboard.press('Control+a')
    await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('button', { name: 'Add to Brain' }).click()
    const t = Object.values((await doc('brain')).things)[0]; assert.equal(t.t, 'Status 429 means wait'); assert.equal(t.n, 'l-b')
    await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('button', { name: 'Make recall card' }).click()
    await page.getByLabel('Question').fill('429?'); await page.getByRole('button', { name: 'Save card' }).click()
    await page.goto(`${URL}#/today`); await page.getByRole('button', { name: 'Show answer' }).click(); assert.ok(await page.locator('.recall .a', { hasText: 'Status 429' }).isVisible())
    await page.getByRole('button', { name: 'I knew it' }).click(); const c = Object.values((await doc('cards')))[0]; assert.equal(c.due, '2027-01-14'); assert.equal(c.l, 'b')
  },
  async 'notes: own note, picture, search, remove and undo'({ page }) {
    await page.goto(`${URL}#/notes`); await page.getByRole('button', { name: 'New note' }).click(); await page.waitForSelector('.prose')
    await page.getByLabel('Note title').fill('Shopping'); await page.keyboard.press('Tab'); await page.click('.prose'); await page.keyboard.type('Milk and labels')
    await page.locator('input[type=file]').setInputFiles('public/icon-180.png'); await page.waitForSelector('.prose img'); await page.waitForTimeout(1500)
    await page.goto(`${URL}#/notes`); await page.getByLabel('Search titles and first lines').fill('milk'); assert.equal(await page.locator('.notecard').count(), 1); assert.ok(await page.getByRole('heading', { name: 'Shopping' }).isVisible())
    const keys = () => page.evaluate(() => Object.keys(localStorage).filter((k) => /(note|img)-/.test(k)).length)
    assert.equal(await keys(), 2); await page.getByRole('button', { name: 'Remove Shopping' }).click(); await page.waitForTimeout(100); assert.equal(await keys(), 0, 'picture goes too')
    await page.getByRole('button', { name: 'Undo' }).click(); await page.waitForTimeout(100); assert.equal(await keys(), 2)
  },
  async 'settings: look, blocks, widgets, backup and restore'({ page, doc }) {
    await page.goto(`${URL}#/settings`)
    await page.getByRole('radio', { name: 'Dark', exact: true }).click(); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark')
    await page.getByRole('radio', { name: 'Liquid glass' }).click(); await page.getByRole('radio', { name: 'sage' }).click(); await page.getByRole('radio', { name: 'Dusk' }).click()
    await page.getByRole('button', { name: 'Remove the block at 07:00' }).click(); assert.ok(await page.getByText('does not fit').isVisible()); await page.getByRole('button', { name: 'Undo' }).click()
    await page.getByRole('switch', { name: 'Hour by hour' }).click()
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()])
    const saved = JSON.parse(readFileSync(await file.path(), 'utf8')); assert.equal(saved.docs.plan.title, 'Test plan'); assert.equal(saved.docs.settings.look, 'glass')
    const put = (o) => page.getByLabel('Backup file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(o)) })
    await put({ v: 1, docs: { '../evil': {} } }); assert.ok(await page.getByText('Unknown part in the file').isVisible())
    saved.docs.plan.title = 'Restored plan'; await put(saved); await page.getByRole('button', { name: 'Restore', exact: true }).click(); await page.waitForTimeout(100); assert.equal((await doc('plan')).title, 'Restored plan')
    await page.goto(`${URL}#/today`); assert.equal(await page.getByRole('heading', { name: 'Hour by hour' }).count(), 0)
  },
  async 'calendar page shows the week and adds own events'({ page, doc }) {
    await page.goto(`${URL}#/calendar`); assert.equal(await page.locator('.calday').count(), 7); assert.ok((await page.locator('.ev').count()) >= 20)
    await page.getByRole('button', { name: 'Add event' }).click(); await page.getByLabel('Title').fill('Dentist'); await page.getByRole('button', { name: 'Add to Google Calendar' }).click()
    assert.equal(Object.values((await doc('cal')).own)[0].t, 'Dentist'); assert.ok(await page.locator('.ev.own', { hasText: 'Dentist' }).isVisible())
  },
  async 'at rest the app does almost nothing'({ page, cdp }) {
    await cdp.send('Performance.enable')
    const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
    for (const p of ['today', 'note/f-idle', 'brain']) {
      await page.goto(`${URL}#/${p}`); await page.waitForTimeout(7000)
      const a = await read(); await page.waitForTimeout(5000); const b = await read()
      const busy = ((b.TaskDuration - a.TaskDuration) / 5) * 100
      console.log(`  ${p}: ${busy.toFixed(2)}% busy, ${b.LayoutCount - a.LayoutCount} layouts in 5 s`)
      assert.ok(busy < 1, `${p} is ${busy.toFixed(1)}% busy`)
    }
  },
}
let bad = 0
for (const [name, run] of Object.entries(tests)) {
  if (only && !name.includes(only)) continue
  const d = await open()
  const { page } = d
  if (!name.startsWith('at rest')) await page.clock.setFixedTime(NOW)
  await page.addInitScript((seed) => { if (!localStorage['study-desk:plan']) for (const [k, v] of Object.entries(seed)) localStorage['study-desk:' + k] = JSON.stringify(v) }, seed)
  const n = () => page.evaluate(() => note.pad.count)
  const tool = (f) => page.evaluate(`import('/study-desk/src/ink/tools.ts').then((m) => { m.${f} })`)
  const doc = (id) => page.evaluate((id) => JSON.parse(localStorage['study-desk:' + id] ?? '{}'), id)
  page.setDefaultTimeout(6000)
  try {
    await run({ ...d, n, tool, doc })
    assert.deepEqual(d.errors, [])
    console.log('ok  ', name)
  } catch (e) {
    bad++
    console.log('FAIL', name, '\n    ', e.message.split('\n').slice(0, 6).join('\n     '), (e.stack.match(/run\.mjs:\d+/) ?? [])[0], d.errors)
    await page.screenshot({ path: `test-results/fail-${bad}.png` }).catch(() => {})
  }
  await d.browser.close()
}
process.exit(bad ? 1 : 0)
