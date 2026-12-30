import { afterEach, expect, test, vi } from 'vitest'
import { mailEvent, NeedsGoogle, api, ownEvent, sync, weekEvents } from '../src/cal'
import { defaults, emptyPlan, type Plan } from '../src/types'

const plan: Plan = { ...emptyPlan, weeks: { 1: { t: 'Basics' } }, gates: { g: { t: 'Gate one', w: 1 } }, lessons: {
  a: { w: 1, o: 1, t: 'Class A', k: 'course', m: 90, by: 'A. Teacher', url: 'https://example.com/a' },
  b: { w: 1, o: 2, t: 'Build B', k: 'build', m: 30 },
} }
const tz = 'Asia/Kolkata', base = 'https://desk/'

test('a week becomes one morning message a day and one event per block', () => {
  const ev = weekEvents(plan, defaults, 1, tz, base, '2027-01-04')
  expect(ev.map((e) => e.id)).toEqual(['sm202701040000', 'sd202701040700', 'sd202701040810', 'sd202701041900'])
  expect(ev[1]).toMatchObject({ summary: 'Class A (1 of 2)', start: { dateTime: '2027-01-04T07:00:00', timeZone: tz }, end: { dateTime: '2027-01-04T08:00:00' } })
  expect(ev[1].description).toContain('Lecturer or source: A. Teacher')
  expect(ev[1].reminders.overrides).toEqual([{ method: 'email', minutes: 10 }, { method: 'popup', minutes: 10 }])
  expect(ev[0].start.dateTime).toBe('2027-01-04T06:30:00')
  expect(ev[0].reminders.overrides).toEqual([{ method: 'email', minutes: 0 }])
  expect(ev[0].description).toContain('07:00 to 08:00  Class A\nA. Teacher\nhttps://example.com/a')
  expect(ev[0].description).toContain('Gate one')
  // Google accepts only 0-9 and a-v in ids.
  expect(ev.every((e) => /^[0-9a-v]{5,}$/.test(e.id))).toBe(true)
})
test('days that have passed are left alone, blocks over midnight end the next day', () => {
  expect(weekEvents(plan, defaults, 1, tz, base, '2027-01-05')).toEqual([])
  expect(ownEvent('so1', { t: 'Late', day: '2027-01-04', from: '23:30', m: 60, mail: 5 }, tz, base).end.dateTime).toBe('2027-01-05T00:30:00')
  expect(mailEvent('2027-01-04', [], plan, { ...defaults, mail: '05:00' }, tz, base).start.dateTime).toBe('2027-01-04T05:00:00')
})

afterEach(() => vi.unstubAllGlobals())
test('sync adds what is new, skips what is equal, removes only its own old events', async () => {
  const want = weekEvents(plan, defaults, 1, tz, base, '2027-01-04')
  const calls: string[] = []
  const equal = { ...want[1], start: { dateTime: want[1].start.dateTime + '+05:30' }, end: { dateTime: want[1].end.dateTime + '+05:30' } }
  vi.stubGlobal('fetch', async (url: string, o: any) => {
    calls.push(`${o.method} ${url.split('/events')[1].split('?')[0] || (o.body ? JSON.parse(o.body).id : 'list')}`)
    if (o.method === 'GET') return new Response(JSON.stringify({ items: [equal, { id: 'sd202701051900' }, { id: 'personalevent' }, { id: 'soabc' }] }))
    if (o.method === 'POST' && o.body.includes('"sd202701040810"')) return new Response('{}', { status: 409 })
    return o.method === 'DELETE' ? new Response(null, { status: 204 }) : new Response('{}')
  })
  await sync('t', 'cal', want, '2027-01-04', '2027-01-11', () => {})
  expect(calls.sort()).toEqual(['DELETE /sd202701051900', 'GET list', 'POST sd202701040810', 'POST sd202701041900', 'POST sm202701040000', 'PUT /sd202701040810'])
})
test('an expired permission asks for Google again', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 401 }))
  await expect(api('t', 'GET', '/x')).rejects.toBeInstanceOf(NeedsGoogle)
})
