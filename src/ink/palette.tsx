import type { JSX } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { Button, Icon } from '../ui/bits'
import { TONES } from '../theme'
import { hue } from './layer'
import { clip, type Pad, RULER } from './pad'
import { choose, inkOn, isBrush, NAMES, own, restyle, ruler, styles, tip, tool, type Tool, whole, WIDTHS, wipe } from './tools'
import type { Brush } from './stroke'

const TOOLS: Tool[] = ['pen', 'fountain', 'mono', 'marker', 'pencil', 'crayon', 'water', 'eraser', 'lasso']
const COLOURS = ['ink', ...Object.keys(TONES)]
const cap = (c: string) => (c === 'ink' ? 'Ink' : c[0].toUpperCase() + c.slice(1))

/** Each tool drawn as the object itself, tip up, wearing its present colour. */
function Art({ t }: { t: Tool }) {
  const c = isBrush(t) ? `var(--${styles.value[t].c}, ${styles.value[t].c})` : 'var(--rose)'
  const tips: Record<Tool, JSX.Element> = {
    pen: <><path d="M15 5l4.5 21h-9z" class="b" /><path d="M15 3l2 9h-4z" fill={c} /></>,
    fountain: <><path d="M15 3l6 14-2.5 9h-7L9 17z" fill={c} /><path d="M15 6v11" class="cut" /></>,
    mono: <><path d="M12 14h6l2 12H10z" class="b" /><rect x="12.8" y="4" width="4.4" height="11" rx="2.2" fill={c} /></>,
    marker: <><path d="M9 18h12v8H9z" class="b" /><path d="M10.5 9.5L19.5 5v13h-9z" fill={c} /></>,
    pencil: <><path d="M15 3l7 23H8z" class="b" /><path d="M15 3l2.9 9.500h-5.800z" fill={c} /></>,
    crayon: <path d="M12.500 5q2.500-1.500 5 0L21 26H9z" fill={c} />,
    water: <path d="M15 2c5.500 8 6.500 16 3.500 24h-7C8.500 18 9.500 10 15 2z" fill={c} />,
    eraser: <rect x="8" y="6" width="14" height="22" rx="6" fill={c} />,
    lasso: <ellipse cx="15" cy="14" rx="9.500" ry="8" class="loop" />,
  }
  return (
    <svg class="art" viewBox="0 0 30 58" aria-hidden="true">
      {tips[t]}
      <path d="M7.500 26h15v32h-15z" class="b" />
      {isBrush(t) && <path d="M7.500 33h15v5h-15z" fill={c} />}
    </svg>
  )
}

function Options({ t }: { t: Tool }) {
  if (t === 'lasso') return null
  if (t === 'eraser')
    return (
      <div class="opts">
        <div class="pick" role="radiogroup" aria-label="Eraser">
          {([[false, 'Part'], [true, 'Whole stroke']] as const).map(([v, n]) => <button type="button" role="radio" aria-checked={whole.value === v} class={whole.value === v ? 'on' : ''} onClick={() => (whole.value = v)}>{n}</button>)}
        </div>
        <Widths of={[5, 8, 12, 20, 34]} now={wipe.value} set={(w) => (wipe.value = w)} max={34} />
      </div>
    )
  const s = styles.value[t]
  return (
    <div class="opts">
      <Widths of={WIDTHS[t]} now={s.w} set={(w) => restyle(t, { w })} max={WIDTHS[t][4]} />
      <label class="dim">Strength<input type="range" min="0.1" max="1" step="0.05" value={s.o} onInput={(e) => restyle(t, { o: Number(e.currentTarget.value) })} /></label>
    </div>
  )
}
const Widths = ({ of, now, set, max }: { of: number[]; now: number; set: (w: number) => void; max: number }) => (
  <div class="widths" role="radiogroup" aria-label="Thickness">
    {of.map((w, i) => <button type="button" role="radio" aria-checked={w === now} aria-label={`Thickness ${i + 1} of 5`} class={w === now ? 'on' : ''} onClick={() => set(w)}><i style={{ width: `${Math.max(3, (w / max) * 26)}px`, height: `${Math.max(3, (w / max) * 26)}px` }} /></button>)}
  </div>
)

function Colours({ pad, done }: { pad: Pad; done?: () => void }) {
  const t = tool.value
  const now = pad.sel.value ? pad.sel.value.items[0].c : isBrush(t) ? styles.value[t].c : ''
  const set = (c: string) => {
    if (pad.sel.value) pad.recolour(c)
    else restyle(isBrush(t) ? t : 'pen', { c })
    if (!pad.sel.value && !isBrush(t)) choose('pen')
    done?.()
  }
  return (
    <div class="swatches" role="radiogroup" aria-label="Colour">
      {[...COLOURS, ...own.value].map((c) => <button type="button" role="radio" aria-checked={c === now} aria-label={cap(c)} title={cap(c)} class={c === now ? 'on' : ''} style={{ '--c': c === 'ink' ? 'var(--ink)' : hue(c) }} onClick={() => set(c)} />)}
      <label class="mix" title="Mix a colour">
        <span class="sr">Mix a colour</span>
        <input type="color" value={now.startsWith('#') ? now : '#7a8f9c'} onChange={(e) => { const c = e.currentTarget.value; own.value = [c, ...own.value.filter((x) => x !== c)].slice(0, 3); set(c) }} />
      </label>
    </div>
  )
}

const toggleRuler = (pad: Pad) => {
  ruler.value = ruler.value ? null : { x: 410, y: pad.middle(), a: 0 }
}

/** The full tool tray, along the bottom of a note. */
export function Tray({ pad }: { pad: Pad }) {
  const [open, setOpen] = useState(false)
  const t = tool.value
  return (
    <div class="tray glass" role="toolbar" aria-label="Drawing tools">
      {open && t !== 'lasso' && <div class="tray-opts glass"><Options t={t} /></div>}
      <div class="tools">
        {TOOLS.map((x) => <button type="button" aria-label={NAMES[x]} title={NAMES[x]} aria-pressed={t === x} class={t === x ? 'on' : ''} onClick={() => (t === x ? setOpen(!open) : choose(x))}><Art t={x} /></button>)}
      </div>
      <Colours pad={pad} />
      <div class="row-btns tight">
        <Button i="ruler" label="Ruler" on={!!ruler.value} onClick={() => toggleRuler(pad)} />
        {clip.value.length > 0 && <Button i="copy" label="Paste copied drawing" onClick={() => pad.paste()} />}
        <Button i="undo" label="Undo drawing" disabled={!pad.canUndo.value} onClick={pad.undo} />
        <Button i="redo" label="Redo drawing" disabled={!pad.canRedo.value} onClick={pad.redo} />
        <Button i="close" label="Close drawing tools" onClick={() => (inkOn.value = false)} />
      </div>
    </div>
  )
}

/** Small tool set that opens where the Pencil is held still. */
export function TipSet({ pad }: { pad: Pad }) {
  const at = tip.value!
  const ref = useRef<HTMLDivElement>(null)
  const close = () => (tip.value = null)
  useEffect(() => {
    const d = ref.current!
    d.style.left = `${Math.max(10, Math.min(at.x - d.offsetWidth / 2, innerWidth - d.offsetWidth - 10))}px`
    const above = at.y - d.offsetHeight - 26
    d.style.top = `${above > 10 ? above : Math.min(at.y + 26, innerHeight - d.offsetHeight - 10)}px`
    d.style.visibility = 'visible'
  }, [at])
  const t = tool.value
  return (
    <div class="tipset glass" ref={ref} role="toolbar" aria-label="Quick drawing tools">
      <div class="tools">
        {TOOLS.map((x) => <button type="button" aria-label={NAMES[x]} aria-pressed={t === x} class={t === x ? 'on' : ''} onClick={() => { choose(x); close() }}><Art t={x} /></button>)}
      </div>
      <Colours pad={pad} done={close} />
      <div class="row-btns tight">
        {isBrush(t) && <Widths of={WIDTHS[t as Brush]} now={styles.value[t].w} set={(w) => { restyle(t as Brush, { w }); close() }} max={WIDTHS[t as Brush][4]} />}
        <Button i="ruler" label="Ruler" on={!!ruler.value} onClick={() => { toggleRuler(pad); close() }} />
        <Button i="undo" label="Undo drawing" disabled={!pad.canUndo.value} onClick={pad.undo} />
        <Button i="redo" label="Redo drawing" disabled={!pad.canRedo.value} onClick={pad.redo} />
        <Button i="more" label="All drawing tools" onClick={() => { inkOn.value = true; close() }} />
      </div>
    </div>
  )
}

/** The part of the drawing caught with the lasso. Drag it, pull its corner, or use the buttons. */
export function Picked({ pad }: { pad: Pad }) {
  const s = pad.sel.value
  const from = useRef<{ id: number; x: number; y: number; grow: boolean } | null>(null)
  const [d, setD] = useState({ x: 0, y: 0, f: 1 })
  if (!s) return null
  const [x0, y0, x1, y1] = s.box
  const start = (grow: boolean) => (e: PointerEvent) => {
    e.stopPropagation()
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    from.current = { id: e.pointerId, x: e.clientX, y: e.clientY, grow }
    pad.drag(true)
  }
  const reach = (e: PointerEvent) => {
    const a = from.current!
    const x = (e.clientX - a.x) / pad.k, y = (e.clientY - a.y) / pad.k
    return a.grow ? { x: 0, y: 0, f: Math.max(0.15, Math.max((x1 - x0 + x) / (x1 - x0), (y1 - y0 + y) / (y1 - y0))) } : { x, y, f: 1 }
  }
  const move = (e: PointerEvent) => {
    if (from.current?.id !== e.pointerId) return
    const n = reach(e)
    pad.drag(true, n.x, n.y, n.f)
    setD(n)
  }
  const end = (e: PointerEvent) => {
    if (from.current?.id !== e.pointerId) return
    const n = reach(e)
    from.current = null
    if (n.f !== 1) pad.scale(n.f)
    else if (n.x || n.y) pad.shift(n.x, n.y)
    pad.drag(false)
    setD({ x: 0, y: 0, f: 1 })
  }
  return (
    <div class="picked no-ink" style={{ left: `${x0}px`, top: `${y0}px`, width: `${(x1 - x0) * d.f}px`, height: `${(y1 - y0) * d.f}px`, translate: `${d.x}px ${d.y}px` }} onPointerDown={start(false)} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <button type="button" class="grip" aria-label="Resize drawing" onPointerDown={start(true)} />
      <div class="picked-menu glass" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => pad.paste(s.items, true)}>Duplicate</button>
        <button type="button" onClick={pad.copy}>Copy</button>
        <button type="button" onClick={() => pad.drop()}><Icon n="trash" s={18} /><span class="sr">Delete</span></button>
      </div>
    </div>
  )
}

/** One finger or the Pencil moves the ruler, two fingers turn it, a mouse wheel turns it by degrees. */
export function RulerView({ pad }: { pad: Pad }) {
  const ps = useRef(new Map<number, { x: number; y: number }>())
  const r = ruler.value
  if (!r) return null
  const pts = () => [...ps.current.values()]
  const angle = () => { const [a, b] = pts(); return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI }
  const mid = () => { const p = pts(); return { x: p.reduce((n, q) => n + q.x, 0) / p.length, y: p.reduce((n, q) => n + q.y, 0) / p.length } }
  const move = (e: PointerEvent) => {
    if (!ps.current.has(e.pointerId)) return
    const m = mid(), a = ps.current.size > 1 ? angle() : 0
    ps.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const n = mid(), b = ps.current.size > 1 ? angle() : 0
    let t = r.a + ((((b - a + 540) % 360) + 360) % 360) - 180
    if (ps.current.size === 1) t = r.a
    ruler.value = { x: r.x + (n.x - m.x) / pad.k, y: r.y + (n.y - m.y) / pad.k, a: t }
  }
  const shown = Math.round((((r.a % 180) + 180) % 180) * 10) / 10
  return (
    <div class="ruler-tool no-ink" style={{ transform: `translate(${r.x - 480}px, ${r.y - RULER}px) rotate(${r.a}deg)`, height: `${RULER * 2}px` }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); ps.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }}
      onPointerMove={move} onPointerUp={(e) => ps.current.delete(e.pointerId)} onPointerCancel={(e) => ps.current.delete(e.pointerId)}
      onWheel={(e) => { e.preventDefault(); ruler.value = { ...r, a: Math.round(r.a + Math.sign(e.deltaY)) } }}>
      <b style={{ transform: `rotate(${-r.a}deg)` }}>{shown > 90 ? Math.round((180 - shown) * 10) / 10 : shown}°</b>
    </div>
  )
}
