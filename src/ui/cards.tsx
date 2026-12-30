import { useState } from 'preact/hooks'
import { answer, type Card } from '../schedule'
import { cards, dropCard, dueCards, noteOfLesson, plan, saveCard, say, today, uid } from '../state'
import { Button, Field, fromDay, Icon, Sheet } from './bits'

export function CardForm({ id, q = '', a = '', l, close }: { id?: string; q?: string; a?: string; l?: string; close: () => void }) {
  const [card, set] = useState({ q, a })
  const save = () => {
    const old = id ? cards.value[id] : undefined
    void saveCard(id ?? uid(), { due: today.value, n: 0, ...old, q: card.q.trim(), a: card.a.trim(), ...(l ? { l } : {}) })
    if (!id) say('Card made. It comes up today, then after 1, 3, 7, 16, 35 and 90 days.')
    close()
  }
  return (
    <Sheet title={id ? 'Edit card' : 'New recall card'} close={close}>
      <Field name="Question"><textarea rows={2} value={card.q} onInput={(e) => set({ ...card, q: e.currentTarget.value })} /></Field>
      <Field name="Answer"><textarea rows={4} value={card.a} onInput={(e) => set({ ...card, a: e.currentTarget.value })} /></Field>
      <div class="row-btns"><Button strong disabled={!card.q.trim() || !card.a.trim()} onClick={save}>Save card</Button>{id && <Button i="trash" onClick={() => { const old = cards.value[id]; close(); void dropCard(id); say('Card removed', () => saveCard(id, old)) }}>Remove</Button>}</div>
    </Sheet>
  )
}

/** One due card at a time: think, look, say honestly whether it was right. */
export function Recall() {
  const [open, setOpen] = useState(false)
  const next = dueCards.value[0]
  if (!next) return <p class="soft">No cards are due. Make one from any note: select text, open the three dots, choose Make recall card.</p>
  const [id, c] = next
  const mark = (right: boolean) => { setOpen(false); void saveCard(id, answer(c, right, today.value)) }
  return (
    <div class="recall">
      <p class="q">{c.q}</p>
      {open
        ? <><p class="a">{c.a}</p><div class="row-btns"><Button onClick={() => mark(false)}>Not yet</Button><Button strong onClick={() => mark(true)}>I knew it</Button>{c.l && plan.value.lessons[c.l] && <a class="btn line" href={`#/note/${noteOfLesson(c.l)}`}>Open note</a>}</div></>
        : <div class="row-btns"><Button strong onClick={() => setOpen(true)}>Show answer</Button><span class="soft">{dueCards.value.length} due</span></div>}
    </div>
  )
}

export default function Cards() {
  const [edit, setEdit] = useState<string | null>(null)
  const all: [string, Card][] = Object.entries(cards.value).sort((a, b) => (a[1].due < b[1].due ? -1 : 1))
  return (
    <main class="page">
      <header><div><h1>Recall cards</h1><p>{all.length} cards, {dueCards.value.length} due today</p></div><Button strong i="plus" onClick={() => setEdit('')}>New card</Button></header>
      <section class="panel gap"><Recall /></section>
      <ul class="rows gap">
        {all.map(([id, c]) => <li><button type="button" class="rowbtn" onClick={() => setEdit(id)}><b>{c.q}</b><small>{c.due <= today.value ? 'Due now' : `Next on ${fromDay(c.due)}`}. Right {c.n} {c.n === 1 ? 'time' : 'times'} in a row</small></button><Icon n="edit" /></li>)}
      </ul>
      {edit !== null && <CardForm id={edit || undefined} q={cards.value[edit]?.q} a={cards.value[edit]?.a} close={() => setEdit(null)} />}
    </main>
  )
}
