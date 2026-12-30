import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { addDays, at, clock, dayKey, fromKey, layWeek, plannedIn, type Slot, span, streak, studied, toMin, weekOf } from '../schedule'
import { addSession, dropSession, late, log, notes, now, plan, saveLesson, saveSettings, say, settings, shownWeek, slots, today, todayMin, todayPlanned, totalMin, week, wholeShare, worked } from '../state'
import { store } from '../store'
import { Bar, Button, Field, fromDay, hm, longDay, Sheet } from './bits'
import { Recall } from './cards'
import { Focus, LessonTick, NoteLink, Source } from './work'

const Head = ({ t, side }: { t: string; side?: ComponentChildren }) => <div class="head"><h2>{t}</h2>{side && <span>{side}</span>}</div>

function Bars() {
  const h = new Date(now.value).getHours()
  const got = studied(worked.value, at(today.value, h * 60), at(today.value, h * 60 + 60))
  const want = plannedIn(slots.value, today.value, h * 60, h * 60 + 60) || 60
  const all = Object.values(plan.value.lessons).reduce((n, l) => n + l.m, 0)
  return (
    <section class="bars" aria-label="Progress">
      <Bar name="This hour" value={got / want} note={`${Math.floor(got)} of ${want} min`} />
      <Bar name="Today" value={todayPlanned.value ? todayMin.value / todayPlanned.value : 0} note={todayPlanned.value ? `${span(Math.floor(todayMin.value))} of ${span(todayPlanned.value)}` : `${span(Math.floor(todayMin.value))}, nothing planned`} />
      <Bar name="Whole plan" value={wholeShare.value} note={`${Math.round((wholeShare.value * all) / 60)} of ${Math.round(all / 60)} h done`} />
    </section>
  )
}

/** Solid is studied, dashed is planned. Tap an hour for its numbers. */
function Hours() {
  const [pick, setPick] = useState<number | null>(null)
  const day = today.value
  const all = Array.from({ length: 24 }, (_, h) => ({ h, got: studied(worked.value, at(day, h * 60), at(day, h * 60 + 60)), want: plannedIn(slots.value, day, h * 60, h * 60 + 60) }))
  const used = all.filter((x) => x.got > 0 || x.want > 0).map((x) => x.h)
  const list = all.slice(Math.min(6, ...used), Math.max(22, ...used) + 1)
  const d = new Date(now.value)
  const line = (d.getHours() + d.getMinutes() / 60 - list[0].h) / list.length
  const p = pick === null ? undefined : all[pick]
  return (
    <section class="panel">
      <Head t="Hour by hour" side={p ? `${clock(p.h * 60)} to ${clock(p.h * 60 + 60)}: ${Math.round(p.got)} min studied, ${p.want} planned` : <span class="key"><i class="solid" />Studied<i class="dash" />Planned</span>} />
      <div class="hours" style={{ '--n': list.length }}>
        {list.map((x) => (
          <button type="button" aria-label={`${clock(x.h * 60)}: ${Math.round(x.got)} minutes studied, ${x.want} planned`} aria-pressed={pick === x.h} class={pick === x.h ? 'on' : ''} onClick={() => setPick(pick === x.h ? null : x.h)} onPointerEnter={(e) => e.pointerType === 'mouse' && setPick(x.h)} onPointerLeave={(e) => e.pointerType === 'mouse' && setPick(null)}>
            <span class="col">{x.want > 0 && <s style={{ height: `${(x.want / 60) * 100}%` }} />}{x.got >= 0.5 && <u style={{ height: `${(x.got / 60) * 100}%` }} />}</span><small>{x.h}</small>
          </button>
        ))}
        {line >= 0 && line <= 1 && <div class="nowline" style={{ left: `${line * 100}%` }}><b>{hm(now.value)}</b></div>}
      </div>
    </section>
  )
}

function Row({ x }: { x: Slot }) {
  const l = x.l ? plan.value.lessons[x.l] : undefined
  const time = <time>{clock(x.from)} to {clock(x.to)}</time>
  if (!l || !x.l) return <li class="work"><span class="tick" />{time}<p><b>Free block</b><small>Catch up, revise, or rest.</small></p></li>
  const live = log.value.live?.l === x.l
  return (
    <li class={`work${live ? ' live' : ''}${l.done ? ' done' : ''}`}>
      <LessonTick lid={x.l} />{time}
      <p><b>{l.t}</b><small><Source l={l} />{(x.parts ?? 1) > 1 && `Part ${x.part} of ${x.parts} this week.`}</small></p>
      <div class="row-btns"><NoteLink lid={x.l} />{!l.done && <Focus lid={x.l} />}<Button i="calendar" label="Add to Calendar" onClick={() => import('./calendar').then((m) => m.addSlot(x))} /></div>
    </li>
  )
}

function Work() {
  const [add, setAdd] = useState(false)
  const mine = slots.value.filter((x) => x.day === today.value)
  const extra = log.value.live && !mine.some((x) => x.l === log.value.live!.l) ? log.value.live : undefined
  const over = late.value
  return (
    <section class="panel">
      <Head t="Today's work" side={<Button i="plus" class="line" onClick={() => setAdd(true)}>Log time</Button>} />
      {!mine.length && !extra && <p class="soft">{week.value < 1 ? 'Nothing is planned before the start date. The notes of week 1 are open already, under Notes.' : 'A rest day. Nothing is planned.'}</p>}
      <ul class="rows plainrows">
        {extra && plan.value.lessons[extra.l] && <li class="work live"><LessonTick lid={extra.l} /><time>Now</time><p><b>{plan.value.lessons[extra.l].t}</b><small>Outside today's plan</small></p><div class="row-btns"><NoteLink lid={extra.l} /><Focus lid={extra.l} /></div></li>}
        {mine.map((x) => <Row key={x.day + x.from} x={x} />)}
      </ul>
      {over.length > 0 && <>
        <Head t="Catch up" side={`${over.length} unfinished from earlier`} />
        <ul class="rows plainrows">{over.slice(0, 4).map(([id, l]) => <li class="work" key={id}><LessonTick lid={id} /><time>Week {l.w}</time><p><b>{l.t}</b><small>{span(l.m)}</small></p><div class="row-btns"><NoteLink lid={id} /><Focus lid={id} />{l.w < week.value && <Button class="line" onClick={() => { const w = l.w; void saveLesson(id, { w: week.value }); say('Moved into this week', () => saveLesson(id, { w })) }}>Move to this week</Button>}</div></li>)}</ul>
      </>}
      {add && <LogTime close={() => setAdd(false)} />}
    </section>
  )
}

function LogTime({ close }: { close: () => void }) {
  const list = Object.entries(plan.value.lessons).sort((a, b) => Math.abs(a[1].w - shownWeek.value) - Math.abs(b[1].w - shownWeek.value) || a[1].w - b[1].w || a[1].o - b[1].o)
  const [l, setL] = useState(list[0]?.[0] ?? '')
  const [day, setDay] = useState(today.value)
  const [from, setFrom] = useState(clock(Math.max(0, new Date().getHours() - 1) * 60))
  const [m, setM] = useState(45)
  const s = at(day, toMin(from))
  const ok = l && m > 0 && s + m * 60e3 <= Date.now() + 60e3
  const recent = Object.entries(log.value.sessions).filter(([, x]) => dayKey(x.s) === day).sort((a, b) => a[1].s - b[1].s)
  return (
    <Sheet title="Log time" close={close}>
      <Field name="What you worked on"><select value={l} onChange={(e) => setL(e.currentTarget.value)}>{list.map(([id, x]) => <option value={id}>Week {x.w}: {x.t}</option>)}</select></Field>
      <div class="two">
        <Field name="Day"><input type="date" max={today.value} value={day} onInput={(e) => e.currentTarget.value && setDay(e.currentTarget.value)} /></Field>
        <Field name="From"><input type="time" value={from} onInput={(e) => e.currentTarget.value && setFrom(e.currentTarget.value)} /></Field>
      </div>
      <Field name="Minutes" hint={ok || m <= 0 ? undefined : 'This would end in the future.'}><input type="number" min={1} max={720} value={m} onInput={(e) => setM(Number(e.currentTarget.value))} /></Field>
      <div class="row-btns"><Button strong disabled={!ok} onClick={() => { void addSession(l, s, s + m * 60e3); close() }}>Add</Button></div>
      {recent.length > 0 && <ul class="rows">{recent.map(([id, x]) => <li><span>{hm(x.s)} to {hm(x.e!)}, {plan.value.lessons[x.l]?.t ?? 'Removed lesson'}{notes.value[`s-${id}`] ? ' (has notes)' : ''}</span><Button i="trash" label="Remove this time" onClick={() => { void dropSession(id); say('Time removed', () => store().patch('log', { sessions: { [id]: x } })) }} /></li>)}</ul>}
    </Sheet>
  )
}

/** The last seven days that belong to this plan week: studied against planned. */
function Week() {
  const first = addDays(today.value, -((fromKey(today.value).getDay() + 6) % 7))
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i))
  const s = settings.value
  const lays = new Map([...new Set(days.map((d) => weekOf(s, d)))].map((w) => [w, w < 1 ? [] : layWeek(plan.value, s, w).slots]))
  const rows = days.map((d) => ({ d, got: studied(worked.value, at(d, 0), at(d, 1440)), want: plannedIn(lays.get(weekOf(s, d))!.filter((x) => x.l), d) }))
  const top = Math.max(60, ...rows.map((r) => Math.max(r.got, r.want)))
  const run = streak(worked.value, s, now.value)
  return (
    <section class="panel">
      <Head t="This week" side={`${span(rows.reduce((n, r) => n + r.got, 0))} studied${run > 1 ? `, ${run} days in a row` : ''}`} />
      <div class="days">{rows.map((r) => <div class={r.d === today.value ? 'on' : ''} role="img" aria-label={`${fromDay(r.d)}: ${span(r.got)} studied, ${span(r.want)} planned`} title={`${span(r.got)} of ${span(r.want)}`}>
        <span class="col">{r.want > 0 && <s style={{ height: `${(r.want / top) * 100}%` }} />}{r.got >= 1 && <u style={{ height: `${(r.got / top) * 100}%` }} />}</span><small>{fromDay(r.d).slice(0, 3)}</small></div>)}</div>
      <p class="soft gap">{span(totalMin.value)} studied since you began</p>
    </section>
  )
}

const RecallBox = () => <section class="panel"><Head t="Recall" side={<a href="#/cards">All cards</a>} /><Recall /></section>

export const WIDGETS: Record<string, [string, () => ComponentChildren]> = {
  bars: ['Progress bars', Bars], hours: ['Hour by hour', Hours], work: ["Today's work", Work], week: ['This week', Week], recall: ['Recall cards', RecallBox],
}

export function Today() {
  const s = settings.value
  const w = week.value
  const p = plan.value
  const gate = Object.values(p.gates).filter((g) => !g.done).sort((a, b) => (a.w ?? 0) - (b.w ?? 0))[0]
  const empty = !Object.keys(p.lessons).length
  const monday = addDays(today.value, -((fromKey(today.value).getDay() + 6) % 7))
  return (
    <main class="page">
      <header>
        <div>
          <h1>{longDay(now.value)}</h1>
          <p>{empty ? 'No plan yet.' : w < 1 ? `Your plan starts on ${longDay(fromKey(s.start))}.` : `Week ${shownWeek.value} of ${Math.max(...Object.values(p.lessons).map((l) => l.w))}, ${p.weeks[shownWeek.value]?.t ?? ''}.${gate ? ` Next gate: ${gate.t}, due week ${gate.w}.` : ''}`}</p>
          {s.goal && <p class="goal">{s.goal}</p>}
        </div>
        {!empty && w < 1 && <Button onClick={() => { const start = s.start; void saveSettings({ start: monday }); say('Plan starts this week', () => saveSettings({ start })) }}>Start this week instead</Button>}
      </header>
      {empty
        ? <section class="panel gap"><h2>Load your plan</h2><p class="soft">Restore a plan file in Settings, or add lessons one by one on the Plan page.</p><div class="row-btns gap"><a class="btn strong" href="#/settings">Open Settings</a><a class="btn" href="#/plan">Open Plan</a></div></section>
        : <div class="widgets">{s.widgets.filter((k) => WIDGETS[k] && !s.hidden.includes(k)).map((k) => { const W = WIDGETS[k][1]; return <div class={`w-${k}`} key={k}><W /></div> })}</div>}
    </main>
  )
}
