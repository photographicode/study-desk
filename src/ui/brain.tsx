import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { pair, suggest, tidy } from '../map'
import { addThing, brain, dropThing, notes, noteTarget, saveThing, say, tie, type Thing, untie } from '../state'
import { DEL, store } from '../store'
import { TONES } from '../theme'
import { Button, Field, Icon, Menu } from './bits'

const W = 176, H = 62
type View = { x: number; y: number; k: number }
/** Where the map was left, kept while the app is open. */
let view: View | undefined

export default function BrainPage() {
  const { things, ties } = brain.value
  const ids = Object.keys(things)
  const [pick, setPick] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [move, setMove] = useState<{ id: string; x: number; y: number } | null>(null)
  const [rope, setRope] = useState<{ x: number; y: number } | null>(null)
  const [find, setFind] = useState('')
  const [fresh, setFresh] = useState('')
  const box = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null)
  const sel = pick && things[pick] ? pick : null

  const place = () => {
    const v = view!
    world.current!.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`
  }
  const fit = () => {
    const r = box.current!.getBoundingClientRect()
    const all = Object.values(brain.value.things)
    if (!all.length) { view = { x: r.width / 2, y: r.height / 2, k: 1 }; return place() }
    const [l, t, rr, b] = [Math.min(...all.map((o) => o.x)) - W / 2, Math.min(...all.map((o) => o.y)) - H / 2, Math.max(...all.map((o) => o.x)) + W / 2, Math.max(...all.map((o) => o.y)) + H / 2]
    const k = Math.max(0.25, Math.min(1.1, (r.width - 60) / (rr - l), (r.height - 60) / (b - t)))
    view = { k, x: r.width / 2 - ((l + rr) / 2) * k, y: r.height / 2 - ((t + b) / 2) * k }
    place()
  }
  useEffect(() => { if (view) place(); else fit() }, [])
  /** Moves the map just enough to show one thing. */
  const show = (id: string) => {
    setPick(id)
    const t = brain.value.things[id], r = box.current!.getBoundingClientRect(), v = view!
    const x = t.x * v.k + v.x, y = t.y * v.k + v.y
    if (x < 100 || y < 50 || x > r.width - 100 || y > r.height - 50) { v.x += r.width / 2 - x; v.y += r.height / 2 - y; place() }
  }

  // ---------- touch, Pencil, mouse ----------
  const hand = useRef({ at: new Map<number, { x: number; y: number }>(), mode: '' as '' | 'map' | 'thing' | 'rope', id: '', sx: 0, sy: 0, moved: false, frame: 0 }).current
  const spot = (e: PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const inMap = (p: { x: number; y: number }) => ({ x: (p.x - view!.x) / view!.k, y: (p.y - view!.y) / view!.k })
  const under = (p: { x: number; y: number }, not?: string) => Object.entries(brain.value.things).reverse().find(([id, t]) => id !== not && Math.abs(t.x - p.x) < W / 2 + 6 && Math.abs(t.y - p.y) < H / 2 + 6)?.[0]
  const down = (e: PointerEvent) => {
    if (e.button > 0) return
    const p = spot(e), target = e.target as Element
    if (target.closest('.map-btns')) return
    box.current!.setPointerCapture(e.pointerId)
    hand.at.set(e.pointerId, p)
    if (hand.at.size > 1) { hand.mode = 'map'; hand.moved = true; setMove(null); setRope(null); return }
    hand.sx = p.x; hand.sy = p.y; hand.moved = false
    const grip = target.closest('.ropeend'), t = target.closest<HTMLElement>('.thing')
    hand.id = t?.dataset.id ?? ''
    hand.mode = grip ? 'rope' : t ? 'thing' : 'map'
  }
  const drag = (e: PointerEvent) => {
    const was = hand.at.get(e.pointerId)
    if (!was) return
    const p = spot(e)
    if (!hand.moved && Math.hypot(p.x - hand.sx, p.y - hand.sy) < 7) return
    hand.moved = true
    const v = view!
    if (hand.mode === 'map') {
      const other = [...hand.at].find(([id]) => id !== e.pointerId)?.[1]
      if (other) {
        const zoom = Math.hypot(p.x - other.x, p.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y))
        const k = Math.max(0.2, Math.min(2.5, v.k * zoom))
        v.x = other.x - ((other.x - v.x) * k) / v.k; v.y = other.y - ((other.y - v.y) * k) / v.k; v.k = k
        v.x += (p.x - was.x) / 2; v.y += (p.y - was.y) / 2
      } else { v.x += p.x - was.x; v.y += p.y - was.y }
      hand.at.set(e.pointerId, p)
      hand.frame ||= requestAnimationFrame(() => { hand.frame = 0; place() })
      return
    }
    hand.at.set(e.pointerId, p)
    hand.frame ||= requestAnimationFrame(() => {
      hand.frame = 0
      if (!hand.at.size) return
      const now = inMap([...hand.at.values()][0]), start = inMap({ x: hand.sx, y: hand.sy })
      if (hand.mode === 'rope') setRope(now)
      else if (hand.mode === 'thing') { const t = brain.value.things[hand.id]; if (t) setMove({ id: hand.id, x: t.x + now.x - start.x, y: t.y + now.y - start.y }) }
    })
  }
  const up = (e: PointerEvent) => {
    if (!hand.at.delete(e.pointerId)) return
    if (hand.at.size) return
    const p = inMap(spot(e)), start = inMap({ x: hand.sx, y: hand.sy })
    if (e.type === 'pointerup') {
      if (hand.mode === 'rope' && sel) { const to = under(p, sel); if (to) join(sel, to) }
      else if (hand.mode === 'thing' && hand.moved) {
        const t = brain.value.things[hand.id]
        if (t) void saveThing(hand.id, { x: Math.round(t.x + p.x - start.x), y: Math.round(t.y + p.y - start.y) })
      } else if (!hand.moved) {
        if (hand.mode === 'thing') touch(hand.id)
        else if (hand.mode === 'map') { setPick(null); setJoining(false) }
      }
    }
    hand.mode = ''
    setMove(null); setRope(null)
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    const v = view!, p = spot(e as unknown as PointerEvent)
    if (e.ctrlKey || e.metaKey || !e.deltaX) {
      const k = Math.max(0.2, Math.min(2.5, v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))))
      v.x = p.x - ((p.x - v.x) * k) / v.k; v.y = p.y - ((p.y - v.y) * k) / v.k; v.k = k
    } else { v.x -= e.deltaX; v.y -= e.deltaY }
    place()
  }
  useEffect(() => {
    const el = box.current!
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { el.removeEventListener('wheel', wheel); cancelAnimationFrame(hand.frame) }
  }, [])

  const join = (a: string, b: string) => {
    setJoining(false)
    setPick(a)
    if (a === b || brain.value.ties[pair(a, b)]) return
    void tie(a, b, '')
    say('Connected', () => untie(pair(a, b)))
  }
  const touch = (id: string) => (joining && sel && id !== sel ? join(sel, id) : setPick(id))
  const add = (e: Event) => {
    e.preventDefault()
    if (!fresh.trim()) return
    const id = addThing(fresh.trim())
    setFresh('')
    requestAnimationFrame(() => brain.value.things[id] && show(id))
  }
  const order = () => {
    const old = Object.fromEntries(ids.map((id) => [id, { x: things[id].x, y: things[id].y }]))
    void store().patch('brain', { things: tidy(things, ties) }).catch(() => {})
    requestAnimationFrame(fit)
    say('Map tidied', () => { void store().patch('brain', { things: Object.fromEntries(Object.entries(old).filter(([id]) => brain.value.things[id])) }); requestAnimationFrame(fit) })
  }
  const at = (id: string): Thing => (move?.id === id ? { ...things[id], ...move } : things[id])
  const near = useMemo(() => new Set(sel ? Object.values(ties).flatMap((t) => (t.a === sel ? [t.b] : t.b === sel ? [t.a] : [])) : []), [sel, ties])
  const seek = find.trim().toLowerCase()
  const hits = seek ? ids.filter((id) => `${things[id].t} ${things[id].d ?? ''}`.toLowerCase().includes(seek)) : []
  const ideas = useMemo(() => (sel ? [] : suggest(brain.value)), [brain.value, sel])

  return (
    <main class="page brain">
      <header>
        <div><h1>Brain</h1><p>{ids.length} {ids.length === 1 ? 'thing' : 'things'} learned, {Object.keys(ties).length} {Object.keys(ties).length === 1 ? 'connection' : 'connections'}</p></div>
        <form class="row-btns addthing" onSubmit={add}><input aria-label="Something new you learned" placeholder="Something new you learned" value={fresh} onInput={(e) => setFresh(e.currentTarget.value)} /><Button strong i="plus" type="submit" disabled={!fresh.trim()}>Add</Button></form>
      </header>
      <div class="brain-in">
        <div class={`map${joining ? ' joining' : ''}`} ref={box} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}>
          <div class="world" ref={world}>
            <svg aria-hidden="true">
              {Object.entries(ties).map(([id, t]) => { if (!things[t.a] || !things[t.b]) return null; const a = at(t.a), b = at(t.b); return <line key={id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} class={sel && (t.a === sel || t.b === sel) ? 'on' : ''} /> })}
              {rope && sel && <line class="rope" x1={at(sel).x} y1={at(sel).y} x2={rope.x} y2={rope.y} />}
            </svg>
            {Object.entries(ties).map(([id, t]) => { if (!t.w || !things[t.a] || !things[t.b] || !(sel && (t.a === sel || t.b === sel))) return null; const a = at(t.a), b = at(t.b); return <span class="why" key={id} style={{ transform: `translate(${(a.x + b.x) / 2}px, ${(a.y + b.y) / 2}px) translate(-50%, -50%)` }}>{t.w}</span> })}
            {ids.map((id) => { const t = at(id); return (
              <button type="button" key={id} data-id={id} data-tone={t.c} aria-pressed={id === sel} class={`thing${id === sel ? ' on' : ''}${near.has(id) ? ' near' : ''}${seek && !hits.includes(id) ? ' faded' : ''}`} style={{ transform: `translate(${t.x - W / 2}px, ${t.y - H / 2}px)` }} onClick={(e) => e.detail === 0 && touch(id)}>
                <span>{t.t}</span>{id === sel && <i class="ropeend"><Icon n="plus" s={18} /></i>}
              </button>) })}
          </div>
          {!ids.length && <p class="empty">Every new thing you learn goes here. Add one above, or answer "One new thing you learned" when you finish a lesson.</p>}
          {joining && <p class="hint glass">Tap the thing it connects with</p>}
          <div class="map-btns glass"><Button i="fit" label="Show the whole map" onClick={fit} /><Button i="tidy" label="Tidy the map" disabled={ids.length < 2} onClick={order} /></div>
        </div>
        <aside class="panel">
          {sel ? <Detail key={sel} id={sel} joining={joining} setJoining={setJoining} show={show} close={() => setPick(null)} /> : <>
            <input type="search" aria-label="Search the map" placeholder="Search the map" value={find} onInput={(e) => setFind(e.currentTarget.value)} />
            {ideas.length > 0 && !seek && <><h2>Maybe connected</h2><ul class="rows">{ideas.map((x) => <li class="idea" key={x.a + x.b}><p><b>{things[x.a].t}</b> and <b>{things[x.b].t}</b><small>{x.why}</small></p><div class="row-btns"><Button onClick={() => join(x.a, x.b)}>Connect</Button><Button class="line" onClick={() => store().patch('brain', { skip: { [pair(x.a, x.b)]: 1 } })}>No</Button></div></li>)}</ul></>}
            <h2>{seek ? `${hits.length} found` : 'Newest'}</h2>
            <ul class="rows">{(seek ? hits : ids.sort((a, b) => things[b].at - things[a].at)).slice(0, 30).map((id) => <li key={id}><button type="button" class="rowbtn" onClick={() => show(id)}><b>{things[id].t}</b>{things[id].d && <small>{things[id].d}</small>}</button></li>)}</ul>
          </>}
        </aside>
      </div>
    </main>
  )
}

function Detail({ id, joining, setJoining, show, close }: { id: string; joining: boolean; setJoining: (v: boolean) => void; show: (id: string) => void; close: () => void }) {
  const { things, ties } = brain.value
  const t = things[id]
  const mine = Object.entries(ties).filter(([, x]) => (x.a === id || x.b === id) && things[x.a] && things[x.b])
  const remove = () => {
    const old = t, was = Object.fromEntries(mine)
    close()
    void dropThing(id)
    say(`${old.t} removed`, () => store().patch('brain', { things: { [id]: old }, ties: was }))
  }
  return (
    <>
      <div class="head"><h2>{joining ? 'Connecting' : 'Learned'}</h2><Button i="close" label="Close" onClick={close} /></div>
      <Field name="What"><textarea rows={2} value={t.t} onChange={(e) => e.currentTarget.value.trim() && saveThing(id, { t: e.currentTarget.value.trim() })} /></Field>
      <Field name="In your own words"><textarea rows={4} value={t.d ?? ''} onChange={(e) => saveThing(id, { d: e.currentTarget.value.trim() || DEL })} /></Field>
      <div class="hues" role="radiogroup" aria-label="Colour">{['', ...Object.keys(TONES)].map((c) => <button type="button" role="radio" aria-checked={(t.c ?? '') === c} aria-label={c || 'No colour'} data-tone={c || undefined} class={(t.c ?? '') === c ? 'on' : ''} onClick={() => saveThing(id, { c: c || DEL })} />)}</div>
      <Menu cls="line" label="Linked note" face={<><Icon n="link" />{t.n ? noteTarget(t.n).title : 'Link a note'}</>}>
        {(shut) => <div class="notepick"><button type="button" class="item" onClick={() => { void saveThing(id, { n: DEL }); shut() }}>No note</button>{Object.entries(notes.value).sort((a, b) => b[1].u - a[1].u).slice(0, 40).map(([nid]) => <button type="button" class={`item${nid === t.n ? ' on' : ''}`} onClick={() => { void saveThing(id, { n: nid }); shut() }}>{noteTarget(nid).title}</button>)}</div>}
      </Menu>
      {t.n && <a class="btn" href={`#/note/${t.n}`}><Icon n="notes" />Open note</a>}
      <div class="head"><h2>Connections</h2><Button i="link" on={joining} onClick={() => setJoining(!joining)}>{joining ? 'Stop' : 'Connect to'}</Button></div>
      <ul class="rows">{mine.map(([k, x]) => { const other = x.a === id ? x.b : x.a; return <li class="tie" key={k}><button type="button" class="rowbtn" onClick={() => show(other)}><b>{things[other].t}</b></button><Button i="close" label={`Disconnect ${things[other].t}`} onClick={() => { void untie(k); say('Disconnected', () => tie(x.a, x.b, x.w ?? '')) }} /><input aria-label="How are they connected?" placeholder="How are they connected?" value={x.w ?? ''} onChange={(e) => tie(x.a, x.b, e.currentTarget.value.trim())} /></li> })}</ul>
      {!mine.length && <p class="soft">Drag the round plus on the map to another thing, or press Connect to.</p>}
      <Button i="trash" class="line" onClick={remove}>Remove</Button>
    </>
  )
}
