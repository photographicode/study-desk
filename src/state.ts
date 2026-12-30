import type { Own } from './cal'
import { computed, effect, signal } from '@preact/signals'
import { addDays, at, type Card, dayKey, inWeek, lastWeek, layWeek, planShare, plannedIn, ranges, type Slot, studied, weekOf } from './schedule'
import { DEL, type Doc, store } from './store'
import { type Block, defaults, emptyPlan, type Lesson, type Log, type Plan, type Session, type Settings } from './types'

export type NoteInfo = { t: string; p?: string; u: number; f?: number }
export type Thing = { t: string; d?: string; c?: string; x: number; y: number; n?: string; at: number }
export type Tie = { a: string; b: string; w?: string }
export type Brain = { things: Record<string, Thing>; ties: Record<string, Tie>; skip?: Record<string, 1> }

export const settings = signal<Settings>(defaults)
export const plan = signal<Plan>(emptyPlan)
export const log = signal<Log>({ sessions: {} })
export const notes = signal<Record<string, NoteInfo>>({})
export const brain = signal<Brain>({ things: {}, ties: {} })
export const cards = signal<Record<string, Card>>({})
export const cal = signal<{ id?: string; own: Record<string, Own>; sent?: Record<string, number> }>({ own: {} })
export const ready = signal(false)

/** The clock the bars read. It moves once a minute, and only while the page is visible. */
export const now = signal(Date.now())
let timer = 0
function tick() {
  clearTimeout(timer)
  now.value = Date.now()
  if (!document.hidden) timer = window.setTimeout(tick, 60e3 - (Date.now() % 60e3) + 50)
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3)

export function connect() {
  const need = new Set(['settings', 'plan', 'log', 'notes', 'brain', 'cards', 'cal'])
  const on = (id: string, set: (d: Doc) => void) =>
    store().watch(id, (d) => {
      set(d ?? {})
      need.delete(id)
      if (!need.size) ready.value = true
    })
  on('settings', (d) => (settings.value = { ...defaults, ...d } as Settings))
  on('plan', (d) => (plan.value = { ...emptyPlan, ...d } as Plan))
  on('log', (d) => (log.value = { sessions: {}, ...d } as Log))
  on('notes', (d) => (notes.value = d))
  on('brain', (d) => (brain.value = { things: {}, ties: {}, ...d } as Brain))
  on('cards', (d) => (cards.value = d))
  on('cal', (d) => (cal.value = { own: {}, ...d } as typeof cal.value))
  document.addEventListener('visibilitychange', tick)
  tick()
  let first = true
  effect(() => {
    const p = todayPlanned.value
    const m = todayMin.value
    // The first run only reads: a goal met before opening the page is not news.
    if (ready.value && p > 0 && m >= p) cheer(`day:${today.value}`, 'Day goal reached', 'All planned time for today is done.', first)
    if (ready.value) first = false
  })
}

export const today = computed(() => dayKey(now.value))
export const week = computed(() => weekOf(settings.value, today.value))
/** The plan week to show: before the start it is week 1, after the end the last one. */
export const shownWeek = computed(() => Math.min(Math.max(1, week.value), lastWeek(plan.value)))
export const slots = computed<Slot[]>(() => (week.value < 1 ? [] : layWeek(plan.value, settings.value, week.value).slots))
export const worked = computed(() => ranges(log.value, now.value))
export const todayPlanned = computed(() => plannedIn(slots.value.filter((x) => x.l), today.value))
export const todayMin = computed(() => studied(worked.value, at(today.value, 0), at(today.value, 1440)))
export const wholeShare = computed(() => planShare(Object.values(plan.value.lessons)))
export const totalMin = computed(() => studied(worked.value, 0, now.value + 1))

export const saveSettings = (part: Partial<Settings>) => store().patch('settings', part)
export const saveBlocks = (blocks: Block[]) => saveSettings({ blocks })

// ---------- focus sessions ----------
export async function startLesson(l: string) {
  if (log.value.live) await stopLesson()
  await store().patch('log', { live: { id: uid(), l, s: Date.now() } })
}
/** Ends the running session. `end` allows closing one that was left running. */
export async function stopLesson(end = Date.now()) {
  const live = log.value.live
  if (!live) return
  const keep = end - live.s >= 60e3 || notes.value[`s-${live.id}`]
  const done: Session = { l: live.l, s: live.s, e: Math.max(end, live.s) }
  await store().patch('log', { live: DEL, ...(keep ? { sessions: { [live.id]: done } } : {}) })
}
export const addSession = (l: string, s: number, e: number) => store().patch('log', { sessions: { [uid()]: { l, s, e } } })
export const dropSession = (id: string) => store().patch('log', { sessions: { [id]: DEL } })

// ---------- lessons ----------
export const saveLesson = (id: string, part: Partial<Lesson> | Doc) => store().patch('plan', { lessons: { [id]: part } })
export const dropLesson = (id: string) => store().patch('plan', { lessons: { [id]: DEL } })

export async function finish(id: string, on: boolean, part: Partial<Lesson> = {}) {
  await saveLesson(id, on ? { ...part, done: Date.now() } : { done: DEL })
  if (!on) return
  if (log.value.live?.l === id) await stopLesson()
  // Work with the new state even if the store has not echoed it yet.
  const p: Plan = { ...plan.value, lessons: { ...plan.value.lessons, [id]: { ...plan.value.lessons[id], done: 1 } } }
  const all = Object.values(p.lessons)
  const { w } = p.lessons[id]
  if (all.every((l) => l.done)) return cheer('plan', 'The whole plan is done', `${all.length} lessons and builds finished.`)
  const month = p.months.find((m) => w >= m.from && w <= m.to)
  if (month && all.filter((l) => l.w >= month.from && l.w <= month.to).every((l) => l.done)) return cheer(`month:${month.from}`, `${month.t} finished`, month.d ?? '')
  if (inWeek(p, w).every(([, l]) => l.done)) return cheer(`week:${w}`, `Week ${w} finished`, p.weeks[w]?.t ?? '')
}
export async function passGate(id: string, on: boolean) {
  await store().patch('plan', { gates: { [id]: { done: on ? Date.now() : DEL } } })
  if (on) cheer(`gate:${id}`, 'Gate passed', plan.value.gates[id].t)
}
export async function passCheck(id: string, on: boolean) {
  await store().patch('plan', { checks: { [id]: { done: on ? Date.now() : DEL } } })
  const g = plan.value.checks[id].g
  if (on && Object.entries(plan.value.checks).every(([k, c]) => c.g !== g || c.done || k === id)) cheer(`list:${g}`, 'Checklist complete', g)
}

// ---------- party ----------
export const party = signal<{ t: string; d: string } | null>(null)
/** Shows the party once per goal, ever. */
export function cheer(key: string, t: string, d: string, quiet = false) {
  if (settings.value.won[key]) return
  saveSettings({ won: { [key]: Date.now() } } as Partial<Settings>)
  if (settings.value.party && !quiet) party.value = { t, d }
}

// ---------- names ----------
export const noteOfLesson = (id: string) => `l-${id}`
/** Title and lesson behind a note id: `l-` lesson, `s-` session, `f-` free note. */
export function noteTarget(id: string): { title: string; lesson?: Lesson; lid?: string; session?: Session } {
  if (id.startsWith('l-')) {
    const lid = id.slice(2)
    const lesson = plan.value.lessons[lid]
    return { title: lesson?.t ?? notes.value[id]?.t ?? 'Deleted lesson', lesson, lid }
  }
  if (id.startsWith('s-')) {
    const sid = id.slice(2)
    const session = log.value.sessions[sid] ?? (log.value.live?.id === sid ? log.value.live : undefined)
    const lesson = session && plan.value.lessons[session.l]
    return { title: lesson ? `Session: ${lesson.t}` : (notes.value[id]?.t ?? 'Study session'), lesson, lid: session?.l, session }
  }
  return { title: notes.value[id]?.t ?? 'Untitled note' }
}

export const dueCards = computed(() => Object.entries(cards.value).filter(([, c]) => c.due <= today.value))
export const late = computed(() => {
  if (week.value < 1) return []
  const seen = new Map<string, string>()
  for (const x of slots.value) if (x.l) seen.set(x.l, x.day)
  return Object.entries(plan.value.lessons)
    .filter(([id, l]) => !l.done && (l.w < week.value || (l.w === week.value && (seen.get(id) ?? '9') < today.value)))
    .sort((a, b) => a[1].w - b[1].w || a[1].o - b[1].o)
})
export const tomorrow = computed(() => addDays(today.value, 1))

// ---------- address ----------
export const route = signal<string[]>([])
const readRoute = () => (route.value = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean))
export const go = (path: string) => (location.hash = '#/' + path)
export function startRouter() {
  addEventListener('hashchange', readRoute)
  readRoute()
}

/** One short message at the bottom of the screen, with an optional way back. */
export const toast = signal<{ t: string; undo?: () => void } | null>(null)
let hush = 0
export function say(t: string, undo?: () => void) {
  clearTimeout(hush)
  toast.value = { t, undo }
  hush = window.setTimeout(() => (toast.value = null), undo ? 8000 : 6000)
}

// ---------- brain ----------
/** Adds a learned thing to the map, in a free spot near the newest ones. */
export function addThing(t: string, part: Partial<Thing> = {}): string {
  const all = Object.values(brain.value.things)
  const id = uid()
  const last = all.sort((a, b) => b.at - a.at)[0] ?? { x: 0, y: 0 }
  let x = last.x, y = last.y
  // Walk outwards in a spiral until nothing is close.
  for (let i = 0; all.some((o) => Math.abs(o.x - x) < 190 && Math.abs(o.y - y) < 84); i++) {
    x = last.x + Math.cos(i * 0.9) * (70 + i * 16)
    y = last.y + Math.sin(i * 0.9) * (50 + i * 11)
  }
  void store().patch('brain', { things: { [id]: { t, x: Math.round(x), y: Math.round(y), at: Date.now(), ...part } } })
  return id
}
export const saveThing = (id: string, part: Doc) => store().patch('brain', { things: { [id]: part } })
export function dropThing(id: string) {
  const ties = Object.fromEntries(Object.entries(brain.value.ties).filter(([, x]) => x.a === id || x.b === id).map(([k]) => [k, DEL]))
  return store().patch('brain', { things: { [id]: DEL }, ties })
}
export const tie = (a: string, b: string, w: string) => store().patch('brain', { ties: { [a < b ? `${a}_${b}` : `${b}_${a}`]: { a, b, w } } })
export const untie = (id: string) => store().patch('brain', { ties: { [id]: DEL } })

// ---------- recall cards ----------
export const saveCard = (id: string, c: Card | Doc) => store().patch('cards', { [id]: c })
export const dropCard = (id: string) => store().patch('cards', { [id]: DEL })
export const saveOwn = (id: string, o: Own | null) => store().patch('cal', { own: { [id]: o ?? DEL } })
