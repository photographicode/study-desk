import { effect, signal } from '@preact/signals'
import { useState } from 'preact/hooks'
import { calendarToken, goToGoogle } from '../auth'
import { api, NeedsGoogle, type Own, ownEvent, put, slotEvent, sync, weekEvents } from '../cal'
import { LOCAL } from '../config'
import { addDays, clock, lastWeek, layWeek, type Slot, span, weekStart } from '../schedule'
import { cal, noteOfLesson, plan, ready, saveOwn, say, settings, shownWeek, today, week } from '../state'
import { store } from '../store'
import { Button, Field, fromDay, Icon, Sheet } from './bits'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const base = location.origin + import.meta.env.BASE_URL
const job = signal<{ done: number; all: number } | null>(null)

/** Runs a calendar job. When Google's permission has run out, it makes the trip to Google and carries on after it. */
async function run(next: string, work: (token: string, calendar: string) => Promise<string>) {
  if (LOCAL) return say('This is the test copy. It does not talk to Google Calendar.')
  const token = calendarToken()
  if (!token) return goToGoogle(next)
  try {
    let id = cal.value.id
    const make = async () => {
      const c = await api(token, 'POST', '/calendars', { summary: 'Study desk', description: 'Made by your study desk', timeZone: zone })
      await store().patch('cal', { id: c.id, sent: {} })
      return c.id as string
    }
    id ??= await make()
    try {
      say(await work(token, id))
    } catch (e: any) {
      // The calendar was removed by hand in Google Calendar: make a new one.
      if (e.status !== 404 && e.status !== 410) throw e
      say(await work(token, await make()))
    }
  } catch (e: any) {
    if (e instanceof NeedsGoogle) return goToGoogle(next)
    say(navigator.onLine ? `Google Calendar: ${e.message}` : 'You are offline. Try again when you are connected.')
  } finally {
    job.value = null
  }
}

export const pushWeeks = (ws: number[]) =>
  run(`weeks:${ws.join(',')}`, async (t, c) => {
    const s = settings.value
    const from = [weekStart(s, ws[0]), today.value].sort()[1]
    const to = addDays(weekStart(s, ws[ws.length - 1]), 7)
    if (from >= to) return 'That week has passed.'
    const want = ws.flatMap((w) => weekEvents(plan.value, s, w, zone, base, from))
    const n = await sync(t, c, want, from, to, (done, all) => (job.value = { done, all }))
    await store().patch('cal', { sent: Object.fromEntries(ws.map((w) => [w, Date.now()])) })
    return n ? `Google Calendar is up to date. ${n} ${n === 1 ? 'change' : 'changes'}.` : 'Google Calendar was already up to date.'
  })
export const addSlot = (x: Slot) =>
  run(`slot:${x.day}:${x.from}:${x.l}`, async (t, c) => {
    await put(t, c, slotEvent(x, plan.value, settings.value, zone, base))
    return `Added to Google Calendar: ${fromDay(x.day)}, ${clock(x.from)}`
  })
export const addLesson = (lid: string) => {
  const mine = layWeek(plan.value, settings.value, plan.value.lessons[lid].w).slots.filter((x) => x.l === lid)
  if (!mine.length) return say('This lesson has no time block yet. Add more blocks in Settings.')
  return run(`lesson:${lid}`, async (t, c) => {
    for (const x of mine) await put(t, c, slotEvent(x, plan.value, settings.value, zone, base))
    return `Added to Google Calendar: ${mine.map((x) => `${fromDay(x.day)} ${clock(x.from)}`).join(', ')}`
  })
}
const addOwn = (id: string) => run(`own:${id}`, async (t, c) => { await put(t, c, ownEvent(id, cal.value.own[id], zone, base)); return 'Added to Google Calendar' })
const removeOwn = (id: string) => run(`gone:${id}`, async (t, c) => {
  await api(t, 'DELETE', `/calendars/${encodeURIComponent(c)}/events/${id}`).catch((e) => { if (e.status !== 404 && e.status !== 410) throw e })
  return 'Removed from Google Calendar'
})
/** Makes an event three minutes from now, so its reminder email can be seen arriving. */
export const tryMail = () =>
  run('try', async (t, c) => {
    const d = new Date(Date.now() + 3 * 60e3)
    const from = clock(d.getHours() * 60 + d.getMinutes())
    await put(t, c, ownEvent(`so${Date.now().toString(32)}`, { t: 'Test reminder from your study desk', day: fromLocal(d), from, m: 5, mail: 1 }, zone, base))
    return 'Test event made. The email should arrive in about two minutes.'
  })
const fromLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10)

/** Carries on with what was asked for before the trip to Google. */
export function resume(next: string) {
  const [what, a = '', b, c] = next.split(':')
  let once = false
  const stop = effect(() => {
    if (!ready.value || once) return
    once = true
    if (what === 'weeks') void pushWeeks(a.split(',').map(Number))
    if (what === 'lesson' && plan.value.lessons[a]) void addLesson(a)
    if (what === 'slot') { const x = layWeek(plan.value, settings.value, plan.value.lessons[c]?.w ?? 0).slots.find((x) => x.day === a && x.from === Number(b)); if (x?.l) void addSlot(x) }
    if (what === 'own' && cal.value.own[a]) void addOwn(a)
    if (what === 'gone') void removeOwn(a)
    if (what === 'try') void tryMail()
  })
  if (once) stop()
}

function OwnForm({ day, close }: { day: string; close: () => void }) {
  const [o, set] = useState<Own>({ t: '', day, from: '18:00', m: 60, mail: 30 })
  const save = () => {
    const id = `so${Date.now().toString(32)}`
    close()
    void saveOwn(id, { ...o, t: o.t.trim() }).then(() => addOwn(id))
  }
  return (
    <Sheet title="Add event" close={close}>
      <Field name="Title"><input value={o.t} onInput={(e) => set({ ...o, t: e.currentTarget.value })} /></Field>
      <div class="two">
        <Field name="Day"><input type="date" value={o.day} onInput={(e) => e.currentTarget.value && set({ ...o, day: e.currentTarget.value })} /></Field>
        <Field name="Starts"><input type="time" value={o.from} onInput={(e) => e.currentTarget.value && set({ ...o, from: e.currentTarget.value })} /></Field>
        <Field name="Minutes"><input type="number" min={5} step={5} value={o.m} onInput={(e) => set({ ...o, m: Number(e.currentTarget.value) || 0 })} /></Field>
        <Field name="Email me before"><select value={o.mail} onChange={(e) => set({ ...o, mail: Number(e.currentTarget.value) })}>{[[5, '5 minutes'], [30, '30 minutes'], [60, '1 hour'], [1440, '1 day']].map(([v, n]) => <option value={v}>{n}</option>)}</select></Field>
      </div>
      <div class="row-btns"><Button strong disabled={!o.t.trim() || o.m < 1} onClick={save}>Add to Google Calendar</Button></div>
    </Sheet>
  )
}

export default function CalendarPage() {
  const [w, setW] = useState(shownWeek.value)
  const [form, setForm] = useState(false)
  const p = plan.value, s = settings.value, last = lastWeek(p)
  const first = weekStart(s, w)
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i))
  const { slots } = layWeek(p, s, w)
  const sent = cal.value.sent?.[w]
  const left = Array.from({ length: last }, (_, i) => i + 1).filter((n) => addDays(weekStart(s, n), 7) > today.value)
  const busy = job.value
  return (
    <main class="page">
      <header>
        <div><h1>Calendar</h1><p>Events go to their own Study desk calendar in your Google account. Reminders arrive in the same Gmail inbox.</p></div>
        <div class="row-btns"><Button i="plus" onClick={() => setForm(true)}>Add event</Button><Button strong i="calendar" disabled={!!busy} onClick={() => pushWeeks([w])}>{sent ? `Update week ${w}` : `Put week ${w} on Google`}</Button></div>
      </header>
      {busy && <div class="bar solo"><div class="track"><div class="fill" style={{ transform: `scaleX(${busy.all ? busy.done / busy.all : 1})` }} /><span class="in">{busy.done} of {busy.all}</span></div></div>}
      <div class="calhead">
        <Button i="back" label="Earlier week" disabled={w <= 1} onClick={() => setW(w - 1)} />
        <h2>Week {w}{w === week.value ? ', now' : ''}: {fromDay(first)} to {fromDay(days[6])}</h2>
        <Button i="next" label="Later week" disabled={w >= last} onClick={() => setW(w + 1)} />
        <span class="soft">{sent ? `On Google since ${fromDay(fromLocal(new Date(sent)))}` : 'Not on Google yet'}</span>
      </div>
      <div class="calweek">
        {days.map((d) => {
          const own = Object.entries(cal.value.own).filter(([, o]) => o.day === d)
          const mine = slots.filter((x) => x.day === d && x.l)
          return (
            <section class={`calday${d === today.value ? ' on' : ''}`}>
              <h3>{fromDay(d)}</h3>
              {!mine.length && !own.length && <p class="soft">Rest</p>}
              {mine.map((x) => <div class={`ev${p.lessons[x.l!].done ? ' done' : ''}`}><a href={`#/note/${noteOfLesson(x.l!)}`}><time>{p.lessons[x.l!].done ? 'Done' : `${clock(x.from)} to ${clock(x.to)}`}</time><b>{p.lessons[x.l!].t}</b></a>{!sent && <button type="button" aria-label={`Add ${p.lessons[x.l!].t} to Google Calendar`} onClick={() => addSlot(x)}><Icon n="plus" s={17} /></button>}</div>)}
              {own.map(([id, o]) => <div class="ev own"><span><time>{o.from}, {span(o.m)}</time><b>{o.t}</b></span><button type="button" aria-label={`Remove ${o.t}`} onClick={() => { void saveOwn(id, null); void removeOwn(id) }}><Icon n="trash" s={16} /></button></div>)}
            </section>
          )
        })}
      </div>
      <section class="panel gap">
        <div class="head"><h2>Whole plan</h2><span>{left.length} weeks left</span></div>
        <p class="soft">Puts every remaining block and the morning email of each day on Google Calendar. Do it again after changing the plan: only the differences are sent.</p>
        <div class="row-btns gap"><Button disabled={!!busy || !left.length} onClick={() => pushWeeks(left)}>Put the whole plan on Google</Button><Button i="bell" disabled={!!busy} onClick={tryMail}>Send a test reminder</Button></div>
      </section>
      {form && <OwnForm day={days.includes(today.value) ? today.value : first} close={() => setForm(false)} />}
    </main>
  )
}
