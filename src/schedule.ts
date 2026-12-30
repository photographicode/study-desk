import type { Lesson, Log, Plan, Settings } from './types'

export const HOUR = 3600e3
export const DAY = 24 * HOUR
const pad = (n: number) => String(n).padStart(2, '0')

/** Local date as YYYY-MM-DD. */
export const dayKey = (d: Date | number) => {
  const x = new Date(d)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}
export const fromKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (key: string, n: number) => {
  const d = fromKey(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}
export const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
export const clock = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`
export const span = (min: number) => {
  const m = Math.round(min)
  if (m < 60) return `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)}` : `${m / 60} h`
}
/** Moment of a minute on a day. Built from local parts, so clock changes cannot shift it. */
export const at = (key: string, min: number) => {
  const d = fromKey(key)
  d.setMinutes(min)
  return d.getTime()
}

export type Slot = { day: string; from: number; to: number; l?: string; part?: number; parts?: number }

export const weekStart = (s: Settings, w: number) => addDays(s.start, (w - 1) * 7)
/** Week number of a day; can be below 1 or above the last week. */
export const weekOf = (s: Settings, day: string) => Math.floor(Math.round((fromKey(day).getTime() - fromKey(s.start).getTime()) / DAY) / 7) + 1
export const lastWeek = (p: Plan) => Math.max(1, ...Object.values(p.lessons).map((l) => l.w), ...Object.keys(p.weeks).map(Number))
export const inWeek = (p: Plan, w: number): [string, Lesson][] =>
  Object.entries(p.lessons).filter(([, l]) => l.w === w).sort((a, b) => a[1].o - b[1].o || (a[0] < b[0] ? -1 : 1))
export const lane = (l: Lesson): 'learn' | 'make' => (l.k === 'course' || l.k === 'exercise' ? 'learn' : 'make')

/**
 * Lays a week's lessons into the daily time blocks, in order.
 * Learning goes to "learn" blocks, building and business to "make" blocks.
 * Work that does not fit is returned in `over` rather than dropped.
 */
export function layWeek(p: Plan, s: Settings, w: number): { slots: Slot[]; over: { l: string; m: number }[] } {
  const first = weekStart(s, w)
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i)).filter((d) => s.days.includes(fromKey(d).getDay()))
  const slots: Slot[] = []
  const over: { l: string; m: number }[] = []
  for (const q of ['learn', 'make'] as const) {
    const todo = inWeek(p, w).filter(([, l]) => lane(l) === q && l.m > 0).map(([l, x]) => ({ l, m: x.m }))
    for (const day of days)
      for (const b of s.blocks.filter((b) => b.q === q && b.m > 0).sort((a, b) => toMin(a.s) - toMin(b.s))) {
        let from = toMin(b.s)
        const end = from + b.m
        while (from < end) {
          const next = todo[0]
          const m = next ? Math.min(next.m, end - from) : end - from
          slots.push({ day, from, to: from + m, l: next?.l })
          from += m
          if (next && !(next.m -= m)) todo.shift()
        }
      }
    over.push(...todo)
  }
  slots.sort((a, b) => (a.day + clock(a.from) < b.day + clock(b.from) ? -1 : 1))
  const count: Record<string, number> = {}
  for (const x of slots) if (x.l) x.part = count[x.l] = (count[x.l] ?? 0) + 1
  for (const x of slots) if (x.l) x.parts = count[x.l]
  return { slots, over }
}

type Range = { l: string; s: number; e: number }
export const ranges = (log: Log, now: number): Range[] => [
  ...Object.values(log.sessions ?? {}).filter((x): x is Range => !!x.e),
  ...(log.live ? [{ l: log.live.l, s: log.live.s, e: Math.max(now, log.live.s) }] : []),
]
/** Minutes of focused work between two moments. Overlapping sessions count once. */
export function studied(rs: Range[], from: number, to: number): number {
  let sum = 0
  let reach = from
  for (const r of [...rs].sort((a, b) => a.s - b.s)) {
    const s = Math.max(r.s, reach)
    const e = Math.min(r.e, to)
    if (e > s) {
      sum += e - s
      reach = e
    }
  }
  return sum / 60e3
}
export const onLesson = (rs: Range[], l: string) => rs.reduce((n, r) => (r.l === l ? n + (r.e - r.s) / 60e3 : n), 0)

export const plannedIn = (slots: Slot[], day: string, from = 0, to = 1440) =>
  slots.reduce((n, x) => (x.day === day ? n + Math.max(0, Math.min(x.to, to) - Math.max(x.from, from)) : n), 0)

/** Share of the plan that is finished, weighted by planned time. */
export function planShare(lessons: Lesson[]): number {
  const all = lessons.reduce((n, l) => n + l.m, 0)
  return all ? lessons.reduce((n, l) => n + (l.done ? l.m : 0), 0) / all : 0
}

/** Days in a row with at least `min` minutes. Rest days do not break it, and neither does today while it is still running. */
export function streak(rs: Range[], s: Settings, now: number, min = 25): number {
  let n = 0
  for (let day = dayKey(now), i = 0; i < 400; day = addDays(day, -1), i++) {
    if (studied(rs, at(day, 0), at(day, 1440)) >= min) n++
    else if (i > 0 && s.days.includes(fromKey(day).getDay())) break
  }
  return n
}

/** Recall cards: days until the next look, by how often it was answered right in a row. */
export const GAPS = [1, 3, 7, 16, 35, 90]
export type Card = { q: string; a: string; l?: string; due: string; n: number }
export const answer = (c: Card, right: boolean, today: string): Card =>
  right ? { ...c, n: c.n + 1, due: addDays(today, GAPS[Math.min(c.n, GAPS.length - 1)]) } : { ...c, n: 0, due: addDays(today, 1) }
