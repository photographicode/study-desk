import { useState } from 'preact/hooks'
import { addThing, dropLesson, finish, log, noteOfLesson, now, plan, saveLesson, say, startLesson, stopLesson, uid, worked } from '../state'
import { lane, onLesson, span } from '../schedule'
import { DEL } from '../store'
import type { Kind, Lesson } from '../types'
import { Button, Field, Group, Icon, Out, Pick, safeUrl, Sheet, Tick } from './bits'

export const KINDS: [Kind, string][] = [['course', 'Class'], ['exercise', 'Exercise'], ['build', 'Build'], ['review', 'Review'], ['business', 'Business']]
export const site = (url?: string) => {
  if (!safeUrl(url)) return ''
  const h = new URL(url!).hostname.replace(/^www\.|^learn\.|^docs\./, '')
  const name = h.split('.').slice(-2)[0]
  return name === 'n8n' ? name : name.replace(/^./, (c) => c.toUpperCase())
}
export const Source = ({ l }: { l: Lesson }) => (
  <>{l.by}{l.by && '. '}{safeUrl(l.url) && <><Out url={l.url}>Open {site(l.url)}</Out>. </>}</>
)

export function Focus({ lid }: { lid: string }) {
  const live = log.value.live
  if (live?.l === lid) return <Button strong i="pause" onClick={() => stopLesson()}>Pause {span(Math.max(0, (now.value - live.s) / 60e3))}</Button>
  const done = onLesson(worked.value, lid)
  return <Button i="play" onClick={() => startLesson(lid)}>{done >= 1 ? 'Continue' : 'Start'}</Button>
}

/** Asked when something is ticked off. Everything but the tick itself is optional. */
export function Finish({ lid, close }: { lid: string; close: () => void }) {
  const l = plan.value.lessons[lid]
  const [conf, setConf] = useState(l.conf ?? 2)
  const [ev, setEv] = useState(l.ev ?? '')
  const [learned, setLearned] = useState('')
  const build = l.k === 'build'
  const go = () => {
    close()
    if (learned.trim()) addThing(learned.trim(), { n: noteOfLesson(lid), c: lane(l) === 'learn' ? 'blue' : 'clay' })
    void finish(lid, true, { conf, ...(safeUrl(ev) ? { ev } : {}) })
  }
  return (
    <Sheet title="Finish this one" close={close}>
      <p>{l.t}</p>
      <Group name="How sure are you?" hint={conf === 1 ? 'It will show up again under Look again on the Plan page.' : undefined}>
        <Pick name="How sure are you?" value={conf} of={[[1, 'Shaky'], [2, 'Fine'], [3, 'Could teach it']]} set={setConf} />
      </Group>
      {build && <Field name="Proof link" hint="A repository, screenshot or demo. Your plan counts a build as done when there is something to show."><input type="url" inputMode="url" placeholder="https://" value={ev} onInput={(e) => setEv(e.currentTarget.value)} /></Field>}
      <Field name="One new thing you learned" hint="Goes on your Brain map, linked to this note."><input value={learned} onInput={(e) => setLearned(e.currentTarget.value)} /></Field>
      <div class="row-btns"><Button strong onClick={go}>Mark done</Button><Button onClick={close}>Not yet</Button></div>
    </Sheet>
  )
}

/** The tick in front of a lesson: ticking asks, unticking offers the way back. */
export function LessonTick({ lid }: { lid: string }) {
  const [ask, setAsk] = useState(false)
  const l = plan.value.lessons[lid]
  return (
    <>
      <Tick on={!!l.done} label={`Done: ${l.t}`} set={(on) => { if (on) setAsk(true); else { const was = l.done; void finish(lid, false); say('Marked as not done', () => saveLesson(lid, { done: was })) } }} />
      {ask && <Finish lid={lid} close={() => setAsk(false)} />}
    </>
  )
}

export function LessonForm({ lid, w, close }: { lid?: string; w: number; close: () => void }) {
  const old = lid ? plan.value.lessons[lid] : undefined
  const [l, set] = useState<Lesson>(old ?? { w, o: 99, t: '', k: 'course', m: 60 })
  const put = (part: Partial<Lesson>) => set({ ...l, ...part })
  const ok = l.t.trim() && l.m > 0 && (!l.url || safeUrl(l.url))
  const save = () => {
    const clean = Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined))
    const id = lid ?? uid()
    const last = Math.max(0, ...Object.values(plan.value.lessons).filter((x) => x.w === l.w).map((x) => x.o))
    void saveLesson(id, { ...clean, o: lid && old!.w === l.w ? l.o : last + 1, by: l.by || DEL, url: l.url || DEL, about: l.about || DEL })
    close()
  }
  const remove = () => {
    close()
    void dropLesson(lid!)
    say('Lesson removed. Its notes are kept.', () => saveLesson(lid!, old!))
  }
  return (
    <Sheet title={lid ? 'Edit lesson' : 'Add lesson'} close={close}>
      <Field name="Title"><input value={l.t} onInput={(e) => put({ t: e.currentTarget.value })} /></Field>
      <Pick name="Kind" value={l.k} of={KINDS} set={(k) => put({ k })} />
      <Field name="Lecturer or source"><input value={l.by ?? ''} onInput={(e) => put({ by: e.currentTarget.value })} /></Field>
      <Field name="Link" hint={l.url && !safeUrl(l.url) ? 'Links start with https://' : undefined}><input type="url" inputMode="url" placeholder="https://" value={l.url ?? ''} onInput={(e) => put({ url: e.currentTarget.value.trim() })} /></Field>
      <Field name="What to do"><textarea rows={3} value={l.about ?? ''} onInput={(e) => put({ about: e.currentTarget.value })} /></Field>
      <div class="two">
        <Field name="Week"><input type="number" min={1} max={99} value={l.w} onInput={(e) => put({ w: Math.max(1, Number(e.currentTarget.value) || 1) })} /></Field>
        <Field name="Minutes"><input type="number" min={5} step={5} value={l.m} onInput={(e) => put({ m: Number(e.currentTarget.value) || 0 })} /></Field>
      </div>
      <div class="row-btns"><Button strong disabled={!ok} onClick={save}>{lid ? 'Save' : 'Add lesson'}</Button>{lid && <Button i="trash" onClick={remove}>Remove</Button>}</div>
    </Sheet>
  )
}

export const NoteLink = ({ lid }: { lid: string }) => <a class="btn" href={`#/note/${noteOfLesson(lid)}`}><Icon n="notes" />Notes</a>
