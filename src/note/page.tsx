import './note.css'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Picked, RulerView, TipSet, Tray } from '../ink/palette'
import { inkOn, tip } from '../ink/tools'
import { addThing, go, log, noteOfLesson, notes, noteTarget, route, say, settings } from '../state'
import { store } from '../store'
import { Button, hm, Icon, shortDay } from '../ui/bits'
import { CardForm } from '../ui/cards'
import { Focus, LessonTick, Source } from '../ui/work'
import { Bar } from './bar'
import { type Open, openNote } from './open'

export default function NotePage() {
  const id = route.value[1] ?? ''
  return <Note key={id} id={id} />
}

/** Class notes first, then one page of notes for every study session of that lesson. */
function Pages({ lid, id }: { lid: string; id: string }) {
  const live = log.value.live?.l === lid ? log.value.live : undefined
  const all = Object.entries(log.value.sessions).filter(([, s]) => s.l === lid).sort((a, b) => b[1].s - a[1].s)
  const chip = (nid: string, face: string) => <a href={`#/note/${nid}`} class={`chip${nid === id ? ' on' : ''}${notes.value[nid] ? ' has' : ''}`} aria-current={nid === id ? 'page' : undefined}>{face}</a>
  if (!live && !all.length) return null
  return (
    <div class="chips" aria-label="Notes for this lesson">
      {chip(noteOfLesson(lid), 'Class notes')}
      {live && chip(`s-${live.id}`, 'This session')}
      {all.map(([sid, s]) => chip(`s-${sid}`, `${shortDay(s.s)}, ${hm(s.s)}`))}
    </div>
  )
}

function Note({ id }: { id: string }) {
  const main = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), doc = useRef<HTMLDivElement>(null)
  const [note, setNote] = useState<Open>()
  const [turn, setTurn] = useState(0)
  const [clash, setClash] = useState(false)
  const [bad, setBad] = useState('')
  const [card, setCard] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const to = noteTarget(id)
  useEffect(() => {
    let mine: Open | undefined
    let left = false
    setNote(undefined)
    setClash(false)
    openNote(id, { scroller: main.current!, stage: stage.current!, host: host.current!, doc: doc.current! }, {
      clash: () => setClash(true),
      stale: () => setTurn((n) => n + 1),
      full: () => setBad('This note is full. Newer text is not being saved. Move part of it into a new note.'),
    }).then((o) => {
      if (left) return o.close()
      mine = o
      const set = o.setLook
      o.setLook = (l) => { set(l); redraw((n) => n + 1) }
      setNote(o)
      if (import.meta.env.DEV) (window as any).note = o
    }, (e) => setBad(`This note could not be opened. ${navigator.onLine ? e.message : 'It has not been opened on this device yet, so it needs a connection.'}`))
    return () => { left = true; mine?.close(); tip.value = null }
  }, [id, turn])
  const free = id.startsWith('f-')
  const theirs = async () => {
    // Leave our copy unsaved: closing would write it over the other one.
    note!.drop()
    setTurn((n) => n + 1)
  }
  return (
    <main class="page note-page" ref={main} data-font={settings.value.font}>
      <header>
        <div>
          {free
            ? <input class="title" aria-label="Note title" placeholder="Untitled note" value={notes.value[id]?.t ?? ''} onChange={(e) => store().patch('notes', { [id]: { t: e.currentTarget.value.trim() || 'Untitled note', u: Date.now() } })} />
            : <h1>{to.title}</h1>}
          {to.lesson && <p><Source l={to.lesson} /></p>}
        </div>
        <div class="row-btns">
          {to.lid && to.lesson && <Focus lid={to.lid} />}
          {to.lid && to.lesson && id.startsWith('l-') && <><Button i="calendar" label="Add to Calendar" onClick={() => import('../ui/calendar').then((m) => m.addLesson(to.lid!))} /><LessonTick lid={to.lid} /></>}
          {free && <Button i="back" onClick={() => go('notes')}>All notes</Button>}
        </div>
      </header>
      {to.lid && to.lesson && <Pages lid={to.lid} id={id} />}
      {to.lesson?.about && <p class="about"><Icon n="plan" s={18} />{to.lesson.about}</p>}
      {bad && <p class="warn" role="alert">{bad}</p>}
      {clash && <div class="warn" role="alert"><span>This note was changed on another device while you were writing here.</span><div class="row-btns"><Button onClick={theirs}>Load the other version</Button><Button strong onClick={() => { note!.flush(); setClash(false) }}>Keep mine</Button></div></div>}
      {note && <Bar note={note} extra={(ed, shut) => {
        const { from, to: end, empty } = ed.state.selection
        const text = ed.state.doc.textBetween(from, end, ' ').trim()
        return <>
          <button type="button" class="item" disabled={empty} onClick={() => { shut(); addThing(text.slice(0, 120), { n: id, ...(text.length > 120 ? { d: text } : {}) }); say('Added to your Brain map') }}><Icon n="brain" />Add to Brain</button>
          <button type="button" class="item" disabled={empty} onClick={() => { shut(); setCard(text) }}><Icon n="cards" />Make recall card</button>
        </>
      }} />}
      {card !== null && <CardForm a={card} l={to.lid} close={() => setCard(null)} />}
      <div class="stage" ref={stage}>
        <div class="paper" ref={host} data-bg={note?.look.bg ?? 'plain'} data-tone={note?.look.tint || undefined}>
          <div class="doc" ref={doc} />
          <div class="over">{note && <><RulerView pad={note.pad} /><Picked pad={note.pad} /></>}</div>
        </div>
      </div>
      {note && inkOn.value && <Tray pad={note.pad} />}
      {note && tip.value && <TipSet pad={note.pad} />}
    </main>
  )
}
