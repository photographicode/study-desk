import { useState } from 'preact/hooks'
import { inWeek } from '../schedule'
import { go, type NoteInfo, noteOfLesson, notes, noteTarget, plan, say, shownWeek, uid } from '../state'
import { DEL, type Doc, store } from '../store'
import { Button, Icon, Pick, shortDay } from './bits'
import { KINDS } from './work'

/** Removes a note with its drawings and pictures. Everything is held in memory until undo is no longer offered. */
async function remove(id: string, info: NoteInfo) {
  const s = store()
  const note = await s.get(`note-${id}`)
  const parts = [`note-${id}`, ...Array.from({ length: note?.n ?? 0 }, (_, n) => `ink-${id}-${n}`), ...[...new Set<string>(String(note?.c ?? '').match(/(?<=img:)[\w-]+/g) ?? [])].map((x) => `img-${x}`)]
  const kept: [string, Doc | undefined][] = await Promise.all(parts.map(async (p) => [p, await s.get(p)] as [string, Doc | undefined]))
  void s.patch('notes', { [id]: DEL }).catch(() => {})
  kept.forEach(([p]) => void s.del(p).catch(() => {}))
  say('Note removed', () => { kept.forEach(([p, d]) => d && void s.put(p, d).catch(() => {})); void s.patch('notes', { [id]: info }).catch(() => {}) })
}

export default function NotesPage() {
  const [find, setFind] = useState('')
  const [kind, setKind] = useState<'all' | 'l' | 's' | 'f'>('all')
  const seek = find.trim().toLowerCase()
  const list = Object.entries(notes.value)
    .map(([id, n]) => ({ id, n, title: noteTarget(id).title, to: noteTarget(id) }))
    .filter((x) => (kind === 'all' || x.id.startsWith(kind)) && (!seek || `${x.title} ${x.n.p ?? ''} ${x.to.lesson?.by ?? ''}`.toLowerCase().includes(seek)))
    .sort((a, b) => b.n.u - a.n.u)
  const w = shownWeek.value
  const now = inWeek(plan.value, w).filter(([id]) => !notes.value[noteOfLesson(id)])
  return (
    <main class="page">
      <header><div><h1>Notes</h1><p>One page for every class, and one for every study session.</p></div><Button strong i="plus" onClick={() => go(`note/f-${uid()}`)}>New note</Button></header>
      <div class="notebar"><input type="search" aria-label="Search titles and first lines" placeholder="Search titles and first lines" value={find} onInput={(e) => setFind(e.currentTarget.value)} /><Pick name="Which notes" value={kind} of={[['all', 'All'], ['l', 'Classes'], ['s', 'Sessions'], ['f', 'My own']]} set={setKind} /></div>
      {list.length > 0 && <div class="tiles">
        {list.map(({ id, n, title, to }) => (
          <article class="notecard" key={id}>
            <a href={`#/note/${id}`}><h3>{title}</h3><p>{n.p || 'Empty'}</p><small>{to.lesson ? `Week ${to.lesson.w}. ` : ''}{shortDay(n.u)}</small></a>
            {(id.startsWith('f-') || !to.lesson) && <Button i="trash" label={`Remove ${title}`} onClick={() => remove(id, n)} />}
          </article>
        ))}
      </div>}
      {!list.length && <p class="soft gap">{seek || kind !== 'all' ? 'Nothing found.' : 'No notes yet. Open one below and start writing.'}</p>}
      {!seek && kind !== 's' && kind !== 'f' && now.length > 0 && <section class="panel gap">
        <div class="head"><h2>Week {w}, not started yet</h2></div>
        <ul class="rows plainrows">{now.map(([id, l]) => <li key={id}><a class="rowbtn" href={`#/note/${noteOfLesson(id)}`}><b>{l.t}</b><small>{[KINDS.find(([k]) => k === l.k)![1], l.by].filter(Boolean).join('. ')}</small></a><Icon n="next" /></li>)}</ul>
      </section>}
    </main>
  )
}
