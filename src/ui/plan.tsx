import { useState } from 'preact/hooks'
import { addDays, fromKey, inWeek, lastWeek, layWeek, onLesson, planShare, span, weekStart } from '../schedule'
import { cal, noteOfLesson, passCheck, passGate, plan, saveLesson, settings, shownWeek, week, worked } from '../state'
import { Button, fromDay, Icon, longDay, Out, safeUrl, Tick } from './bits'
import { LessonForm, LessonTick, NoteLink, Source } from './work'

export default function PlanPage() {
  const p = plan.value, s = settings.value
  const [w, setW] = useState(shownWeek.value)
  const [form, setForm] = useState<{ lid?: string } | null>(null)
  const last = lastWeek(p)
  const mine = inWeek(p, w)
  const { over } = layWeek(p, s, w)
  const spare = over.reduce((n, x) => n + x.m, 0)
  const first = weekStart(s, w)
  const gates = Object.entries(p.gates).sort((a, b) => (a[1].w ?? 0) - (b[1].w ?? 0))
  const groups = [...new Set(Object.values(p.checks).map((c) => c.g))]
  const shaky = Object.entries(p.lessons).filter(([, l]) => l.done && l.conf === 1)
  const move = (i: number, by: number) => {
    const list = mine.map(([id]) => id)
    ;[list[i], list[i + by]] = [list[i + by], list[i]]
    list.forEach((id, o) => p.lessons[id].o !== o + 1 && void saveLesson(id, { o: o + 1 }))
  }
  return (
    <main class="page">
      <header>
        <div><h1>{p.title}</h1><p>{longDay(fromKey(s.start))} to {longDay(fromKey(addDays(weekStart(s, last), 6)))}</p></div>
        <Button strong i="calendar" onClick={() => import('./calendar').then((m) => m.pushWeeks([w]))}>{cal.value.sent?.[w] ? 'Update' : 'Put'} week {w} on Calendar</Button>
      </header>
      <div class="months">{p.months.map((m, i) => { const ls = Object.values(p.lessons).filter((l) => l.w >= m.from && l.w <= m.to); return (
        <button type="button" class={w >= m.from && w <= m.to ? 'on' : ''} onClick={() => setW(m.from)}><i style={{ transform: `scaleX(${planShare(ls)})` }} /><b>Month {i + 1}</b><small>{m.t}</small></button>) })}</div>
      <div class="weeks" role="group" aria-label="Weeks">{Array.from({ length: last }, (_, i) => i + 1).map((n) => { const share = planShare(inWeek(p, n).map(([, l]) => l)); return (
        <button type="button" class={`${n === w ? 'on' : ''}${n === week.value ? ' now' : ''}`} aria-pressed={n === w} aria-label={`Week ${n}, ${Math.round(share * 100)} percent done`} onClick={() => setW(n)}><i style={{ transform: `scaleY(${share})` }} /><span>{n}</span></button>) })}</div>
      <div class="cols">
        <section class="panel">
          <div class="head"><h2>Week {w}, {p.weeks[w]?.t ?? 'open'}</h2><span>{fromDay(first)} to {fromDay(addDays(first, 6))}</span></div>
          {p.weeks[w]?.d && <p class="soft">{p.weeks[w].d}</p>}
          <ul class="rows plainrows">
            {mine.map(([id, l], i) => { const got = onLesson(worked.value, id); return (
              <li class={`work planrow${l.done ? ' done' : ''}`} key={id}>
                <LessonTick lid={id} />
                <p><b>{l.t}</b><small><Source l={l} />{got >= 1 ? `${span(got)} of ${span(l.m)}.` : `${span(l.m)}.`}{safeUrl(l.ev) && <> <Out url={l.ev}>Proof</Out></>}</small></p>
                <div class="row-btns"><NoteLink lid={id} />
                  <Button i="up" label="Move up" disabled={i === 0} onClick={() => move(i, -1)} /><Button i="down" label="Move down" disabled={i === mine.length - 1} onClick={() => move(i, 1)} /><Button i="edit" label={`Edit ${l.t}`} onClick={() => setForm({ lid: id })} /></div>
              </li>) })}
          </ul>
          {spare > 0 && <p class="soft">{span(spare)} of this week does not fit into your time blocks. <a href="#/settings">Change blocks</a></p>}
          <div class="row-btns gap"><Button i="plus" onClick={() => setForm({})}>Add lesson, lecturer or link</Button></div>
        </section>
        <div class="stack">
          <section class="panel">
            <div class="head"><h2>Quality gates</h2><span>{gates.filter(([, g]) => g.done).length} of {gates.length}</span></div>
            <ul class="rows plainrows">{gates.map(([id, g]) => <li class="gate"><Tick on={!!g.done} label={`Passed: ${g.t}`} set={(v) => passGate(id, v)} /><p><b>{g.t}</b><small>{g.d} Due week {g.w}.</small></p></li>)}</ul>
          </section>
          {shaky.length > 0 && <section class="panel"><div class="head"><h2>Look again</h2><span>You marked these shaky</span></div><ul class="rows plainrows">{shaky.map(([id, l]) => <li><a href={`#/note/${noteOfLesson(id)}`}>{l.t}</a><Button class="line" onClick={() => saveLesson(id, { conf: 2 })}>Fine now</Button></li>)}</ul></section>}
          {groups.map((g) => { const cs = Object.entries(p.checks).filter(([, c]) => c.g === g); return (
            <details class="panel"><summary><h2>{g}</h2><span>{cs.filter(([, c]) => c.done).length} of {cs.length}</span><Icon n="down" /></summary>
              <ul class="rows plainrows">{cs.map(([id, c]) => <li class="gate"><Tick on={!!c.done} label={c.t} set={(v) => passCheck(id, v)} /><p>{c.t}</p></li>)}</ul></details>) })}
        </div>
      </div>
      {form && <LessonForm lid={form.lid} w={w} close={() => setForm(null)} />}
    </main>
  )
}
