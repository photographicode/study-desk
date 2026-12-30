import { addDays, clock, layWeek, type Slot, span, toMin, weekOf } from './schedule'
import type { Plan, Settings } from './types'

type When = { dateTime: string; timeZone: string }
export type Ev = { id: string; summary: string; description: string; start: When; end: When; transparency?: 'transparent'; reminders: { useDefault: false; overrides: { method: 'email' | 'popup'; minutes: number }[] } }
export type Own = { t: string; day: string; from: string; m: number; mail: number }

const when = (day: string, min: number, tz: string): When => ({ dateTime: `${addDays(day, Math.floor(min / 1440))}T${clock(min % 1440)}:00`, timeZone: tz })
const flat = (day: string, min: number) => day.replaceAll('-', '') + clock(min).replace(':', '')
const remind = (mail: boolean, popup: number | null) => ({ useDefault: false as const, overrides: [...(mail ? [{ method: 'email' as const, minutes: popup ?? 0 }] : []), ...(popup === null ? [] : [{ method: 'popup' as const, minutes: popup }])] })

/** Ids are built from the time, so adding the same block twice changes it instead of doubling it. */
export function slotEvent(x: Slot, p: Plan, s: Settings, tz: string, base: string): Ev {
  const l = p.lessons[x.l!]
  const part = (x.parts ?? 1) > 1 ? ` (${x.part} of ${x.parts})` : ''
  return {
    id: `sd${flat(x.day, x.from)}`,
    summary: l.t + part,
    description: [l.about, l.by && `Lecturer or source: ${l.by}`, l.url, `Notes: ${base}#/note/l-${x.l}`].filter(Boolean).join('\n\n'),
    start: when(x.day, x.from, tz),
    end: when(x.day, x.to, tz),
    reminders: remind(s.mailBlocks, 10),
  }
}
/** The morning message: one event a day whose email reminder lists the whole day. */
export function mailEvent(day: string, slots: Slot[], p: Plan, s: Settings, tz: string, base: string): Ev {
  const mine = slots.filter((x) => x.l)
  const total = mine.reduce((n, x) => n + x.to - x.from, 0)
  const lines = mine.map((x) => { const l = p.lessons[x.l!]; return [`${clock(x.from)} to ${clock(x.to)}  ${l.t}`, l.by, l.url].filter(Boolean).join('\n') })
  const w = weekOf(s, day)
  const gates = Object.values(p.gates).filter((g) => g.w === w && !g.done).map((g) => `Gate due this week: ${g.t}`)
  return {
    id: `sm${flat(day, 0)}`,
    summary: `Study plan for today: ${span(total)}`,
    description: [`Week ${w}: ${p.weeks[w]?.t ?? ''}`, ...lines, ...gates, `Open your desk: ${base}`].join('\n\n'),
    start: when(day, toMin(s.mail), tz),
    end: when(day, toMin(s.mail) + 15, tz),
    transparency: 'transparent',
    reminders: remind(true, null),
  }
}
export function weekEvents(p: Plan, s: Settings, w: number, tz: string, base: string, from: string): Ev[] {
  const slots = layWeek(p, s, w).slots.filter((x) => x.l && x.day >= from)
  const days = [...new Set(slots.map((x) => x.day))]
  return [...days.map((d) => mailEvent(d, slots.filter((x) => x.day === d), p, s, tz, base)), ...slots.map((x) => slotEvent(x, p, s, tz, base))]
}
export const ownEvent = (id: string, o: Own, tz: string, base: string): Ev => ({
  id, summary: o.t, description: `Added from your study desk: ${base}`, start: when(o.day, toMin(o.from), tz), end: when(o.day, toMin(o.from) + o.m, tz), reminders: remind(true, o.mail),
})

// ---------- Google Calendar ----------
export class NeedsGoogle extends Error {}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export async function api(token: string, method: string, path: string, body?: unknown): Promise<any> {
  for (let n = 0; ; n++) {
    const r = await fetch(`https://www.googleapis.com/calendar/v3${path}`, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
    if (r.status === 204) return
    const j = await r.json().catch(() => ({}))
    if (r.ok) return j
    if (r.status === 401) throw new NeedsGoogle()
    const why = j.error?.errors?.[0]?.reason ?? ''
    const busy = r.status === 429 || r.status >= 500 || /rateLimit/i.test(why)
    if (!busy || n > 4) throw Object.assign(new Error(j.error?.message ?? `Google Calendar answered ${r.status}`), { status: r.status })
    await wait(2 ** n * 700 + Math.random() * 400)
  }
}
const same = (a: Ev, b: any) => b && b.status !== 'cancelled' && a.summary === b.summary && a.description === b.description && b.start?.dateTime?.slice(0, 16) === a.start.dateTime.slice(0, 16) && b.end?.dateTime?.slice(0, 16) === a.end.dateTime.slice(0, 16) && JSON.stringify(a.reminders.overrides.map((o) => o.method + o.minutes).sort()) === JSON.stringify((b.reminders?.overrides ?? []).map((o: any) => o.method + o.minutes).sort())
export async function put(token: string, cal: string, e: Ev) {
  const at = `/calendars/${encodeURIComponent(cal)}/events`
  try {
    await api(token, 'POST', at, e)
  } catch (x: any) {
    if (x.status !== 409) throw x
    await api(token, 'PUT', `${at}/${e.id}`, { ...e, status: 'confirmed' })
  }
}
/** Makes the calendar match `want` between two days. Only events made by this app for the plan are ever removed. */
export async function sync(token: string, cal: string, want: Ev[], from: string, to: string, tick: (done: number, all: number) => void) {
  const at = `/calendars/${encodeURIComponent(cal)}/events`
  const have = new Map<string, any>()
  let page = ''
  do {
    const q = new URLSearchParams({ timeMin: new Date(`${from}T00:00:00`).toISOString(), timeMax: new Date(`${to}T00:00:00`).toISOString(), maxResults: '2500', ...(page ? { pageToken: page } : {}) })
    const r = await api(token, 'GET', `${at}?${q}`)
    for (const e of r.items ?? []) have.set(e.id, e)
    page = r.nextPageToken ?? ''
  } while (page)
  const ids = new Set(want.map((e) => e.id))
  const jobs: (() => Promise<unknown>)[] = [
    ...want.filter((e) => !same(e, have.get(e.id))).map((e) => () => put(token, cal, e)),
    ...[...have.keys()].filter((id) => /^s[dm]\d{12}$/.test(id) && !ids.has(id)).map((id) => () => api(token, 'DELETE', `${at}/${id}`)),
  ]
  const all = jobs.length
  let done = 0
  tick(0, all)
  const work = async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { await j(); tick(++done, all) } }
  await Promise.all([work(), work(), work()])
  return all
}
