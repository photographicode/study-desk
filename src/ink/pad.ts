import { effect, signal } from '@preact/signals'
import { settings, uid } from '../state'
import { onTheme } from '../theme'
import { fillOf, hue, type Item, Layer, PAGE, paint, toItem, toStroke } from './layer'
import { bounds, type Box, curve, cut, evenWidth, factor, inside, type Pts, ribbon, simplify, type Stroke, tidy, touches } from './stroke'
import { inkOn, isBrush, penSeen, ruler, sawPen, styles, tip, tool, whole, wipe } from './tools'

export type Block = { id: string; top: number; bottom: number; left: number; right: number }
type Look = Pick<Item, 'x' | 'ay' | 'w' | 'c' | 'p'>
type Op = { before: Item[]; after: Item[]; mod: { a: Item; from: Look; to: Look }[] }
type Live = { id: number; kind: 'draw' | 'erase' | 'lasso'; x0: number; y0: number; p: Pts; done: number; tail: Pts; f: number; long: number; snap?: Pts; side: number; before: Item[]; path: number }

const FULL = 140_000
export const RULER = 40
const look = (a: Item): Look => ({ x: a.x, ay: a.ay, w: a.w, c: a.c, p: a.p })
/** Strokes copied with the lasso. Kept while the app is open, so they can go into another note. */
export const clip = signal<Item[]>([])

type Opts = {
  host: HTMLElement
  scroller: HTMLElement
  blocks: () => Block[]
  changed: () => void
  tapped: (x: number, y: number) => void
  room: (bottom: number) => void
}

export class Pad {
  layer: Layer
  k = 1
  canUndo = signal(false)
  canRedo = signal(false)
  sel = signal<{ items: Item[]; box: Box } | null>(null)
  private back: Op[] = []
  private ahead: Op[] = []
  private wet = document.createElement('canvas')
  private g = this.wet.getContext('2d')!
  private wetTop = 0
  private ring = document.createElement('div')
  private cover = document.createElement('div')
  private live?: Live
  private rect = new DOMRect()
  private hold = 0
  private still = 0
  private stopIt = false
  private lastPen = 0
  private stale = new Set<number>()
  private size: number[] = [0]
  private blocks: Block[] = []
  private off: (() => void)[] = []
  private taps = { n: 0, t: 0, moved: false, at: new Map<number, Touch>() }

  constructor(private o: Opts) {
    const box = document.createElement('div')
    box.className = 'ink-layer'
    this.wet.className = 'wet'
    this.ring.className = 'ring'
    this.cover.className = 'cover'
    o.host.append(this.cover, box, this.wet, this.ring)
    this.layer = new Layer(box, o.scroller, () => this.res())
    const on = <T extends Event>(t: EventTarget, n: string, f: (e: T) => void, opt?: AddEventListenerOptions) => {
      t.addEventListener(n, f as EventListener, opt)
      this.off.push(() => t.removeEventListener(n, f as EventListener, opt))
    }
    const h = o.host
    on<PointerEvent>(h, 'pointerdown', this.down, { capture: true })
    on<PointerEvent>(h, 'pointermove', this.move)
    on<PointerEvent>(h, 'pointerup', this.up)
    on<PointerEvent>(h, 'pointercancel', this.up)
    on<PointerEvent>(h, 'pointerleave', () => (this.ring.style.display = 'none'))
    on<TouchEvent>(h, 'touchstart', this.touch, { capture: true, passive: false })
    on<TouchEvent>(h, 'touchmove', (e) => this.live && e.cancelable && e.preventDefault(), { passive: false })
    on<TouchEvent>(h, 'touchend', this.lift, { passive: true })
    on<MouseEvent>(this.cover, 'click', this.tap)
    on<MouseEvent>(h, 'contextmenu', (e) => performance.now() - this.lastPen < 1500 && e.preventDefault())
    const recolour = () => this.layer.recolour()
    onTheme.add(recolour)
    this.off.push(() => onTheme.delete(recolour))
    this.off.push(effect(() => { this.cover.hidden = !(inkOn.value || (penSeen.value && !settings.value.scribble)) }))
    this.off.push(effect(() => { if (tool.value !== 'lasso') this.sel.value = null }))
  }
  destroy() {
    clearTimeout(this.hold)
    clearTimeout(this.still)
    this.off.forEach((f) => f())
    this.layer.stop()
    this.wet.width = this.wet.height = 0
    ruler.value = null
  }
  private res = () => Math.min(devicePixelRatio || 1, settings.value.cool ? 1.25 : 2) * this.k
  fit(k: number) {
    this.k = k
    this.layer.dirty()
  }

  // ---------- saving ----------
  load(chunks: Stroke[][]) {
    this.layer.items = chunks.flatMap((c, k) => c.map((s) => toItem(s, k)))
    this.size = chunks.length ? chunks.map((c) => c.reduce((n, s) => n + s.d.length + 90, 0)) : [0]
    this.back = []
    this.ahead = []
    this.sel.value = null
    this.flags()
    this.place(true)
    this.layer.dirty()
  }
  /** Changed parts, ready to be saved. Each stays far below the database's limit for one document. */
  takeDirty(): { n: number; s: string }[] {
    const out = [...this.stale].map((n) => {
      const s = JSON.stringify(this.layer.items.filter((a) => a.k === n).map(toStroke))
      this.size[n] = s.length
      return { n, s }
    })
    this.stale.clear()
    return out
  }
  get parts() { return this.size.length }
  get count() { return this.layer.items.length }

  // ---------- staying with the text ----------
  private block(x: number, y: number): Block | undefined {
    let last: Block | undefined, hit: Block | undefined
    for (const b of this.blocks) {
      if (b.top > y) continue
      if (y <= b.bottom && x >= b.left && x <= b.right) hit = b
      else if (!last || b.top >= last.top) last = b
    }
    return hit ?? last
  }
  private anchor(a: Item) {
    const b = this.block(a.x + (a.box[0] + a.box[2]) / 2, a.ay + (a.box[1] + a.box[3]) / 2)
    a.b = b?.id
    a.y = a.ay - (b?.top ?? 0)
  }
  /** Call after the text moved: ink follows the block it was drawn on. */
  place(quiet = false) {
    if (this.live) return
    this.blocks = this.o.blocks()
    const at = new Map(this.blocks.map((b) => [b.id, b.top]))
    for (const a of this.layer.items) {
      const top = a.b ? at.get(a.b) : 0
      if (top === undefined) {
        // Its paragraph is gone. Leave the ink where it is and tie it to what is there now.
        this.anchor(a)
        this.stale.add(a.k)
        continue
      }
      const y = top + a.y
      if (Math.abs(y - a.ay) < 0.4) continue
      if (!quiet) this.layer.dirtyItem(a)
      a.ay = y
      if (!quiet) this.layer.dirtyItem(a)
    }
    const s = this.sel.value
    if (s) this.sel.value = { items: s.items, box: this.around(s.items) }
    this.o.room(this.layer.bottom())
  }
  private around = (items: Item[]): Box => items.reduce<Box>((m, a) => [Math.min(m[0], a.x + a.box[0]), Math.min(m[1], a.ay + a.box[1]), Math.max(m[2], a.x + a.box[2]), Math.max(m[3], a.ay + a.box[3])], [1e9, 1e9, -1e9, -1e9])

  // ---------- history ----------
  private flags() {
    this.canUndo.value = this.back.length > 0
    this.canRedo.value = this.ahead.length > 0
  }
  private commit(op: Op) {
    this.back.push(op)
    if (this.back.length > 200) this.back.shift()
    this.ahead = []
    this.after(op)
  }
  private after(op: Op) {
    const a = new Set(op.before), b = new Set(op.after)
    for (const x of [...op.before.filter((x) => !b.has(x)), ...op.after.filter((x) => !a.has(x)), ...op.mod.map((m) => m.a)]) this.stale.add(x.k)
    this.flags()
    this.o.room(this.layer.bottom())
    this.o.changed()
  }
  private wear(a: Item, l: Look) {
    this.layer.dirtyItem(a)
    Object.assign(a, l, { path: undefined })
    a.box = bounds(a.p, a.w)
    this.anchor(a)
    this.layer.dirtyItem(a)
  }
  private step(from: Op[], to: Op[], list: 'before' | 'after', side: 'from' | 'to') {
    const op = from.pop()
    if (!op) return
    this.sel.value = null
    const now = new Set(this.layer.items), want = new Set(op[list])
    for (const a of now) if (!want.has(a)) this.layer.dirtyItem(a)
    this.layer.items = op[list].slice()
    const tops = new Map(this.blocks.map((b) => [b.id, b.top]))
    for (const a of want) if (!now.has(a)) {
      // The text may have moved while this stroke was away.
      a.ay = a.y + ((a.b && tops.get(a.b)) || 0)
      this.layer.dirtyItem(a)
    }
    for (const m of op.mod) this.wear(m.a, m[side])
    to.push(op)
    this.after(op)
  }
  undo = () => this.step(this.back, this.ahead, 'before', 'from')
  redo = () => this.step(this.ahead, this.back, 'after', 'to')

  // ---------- selection ----------
  private change(make: (l: Look, a: Item) => Partial<Look>) {
    const s = this.sel.value
    if (!s) return
    const mod = s.items.map((a) => {
      const from = look(a)
      const to = { ...from, ...make(from, a) }
      this.wear(a, to)
      return { a, from, to }
    })
    this.commit({ before: this.layer.items, after: this.layer.items, mod })
    this.sel.value = { items: s.items, box: this.around(s.items) }
  }
  shift = (dx: number, dy: number) => this.change((l) => ({ x: l.x + dx, ay: l.ay + dy }))
  recolour = (c: string) => this.change(() => ({ c }))
  scale(f: number) {
    const [x0, y0] = this.sel.value!.box
    this.change((l) => ({ x: x0 + (l.x - x0) * f, ay: y0 + (l.ay - y0) * f, w: l.w * f, p: l.p.map((v, i) => (i % 3 === 2 ? v : v * f)) }))
  }
  drop() {
    const s = this.sel.value
    if (!s) return
    const gone = new Set(s.items)
    s.items.forEach(this.layer.dirtyItem)
    this.swap(this.layer.items.filter((a) => !gone.has(a)))
    this.sel.value = null
  }
  copy = () => (clip.value = this.sel.value?.items.map((a) => ({ ...a })) ?? [])
  /** Puts copies on the page: near the originals, or in the middle of the view when they come from elsewhere. */
  paste(items = clip.value, near = false) {
    if (!items.length) return
    const b = this.around(items)
    this.measure()
    const mid = this.wetTop + (this.o.scroller.clientHeight / this.k) * 0.4
    const dy = near ? 22 : mid - (b[1] + b[3]) / 2
    const fresh = items.map((a): Item => ({ ...a, i: uid(), k: this.size.length - 1, x: a.x + (near ? 22 : 0), ay: a.ay + dy, path: undefined }))
    fresh.forEach((a) => { this.anchor(a); this.layer.dirtyItem(a) })
    this.swap([...this.layer.items, ...fresh])
    tool.value = 'lasso'
    this.sel.value = { items: fresh, box: this.around(fresh) }
  }
  private swap(after: Item[]) {
    const before = this.layer.items
    this.layer.items = after
    this.commit({ before, after, mod: [] })
  }
  /** Shows the selection on the top canvas while a finger or Pencil drags it. */
  drag(on: boolean, dx = 0, dy = 0, f = 1) {
    const s = this.sel.value
    if (!s) return
    if (on && !this.layer.hidden.size) {
      this.measure()
      this.wet.style.opacity = '1'
      s.items.forEach((a) => { this.layer.hidden.add(a); this.layer.dirtyItem(a); paint(this.g, a, -this.wetTop) })
    }
    this.wet.style.transformOrigin = `${s.box[0]}px ${s.box[1] - this.wetTop}px`
    this.wet.style.transform = on ? `translate(${dx}px,${dy}px) scale(${f})` : ''
    if (on) return
    s.items.forEach(this.layer.dirtyItem)
    this.layer.hidden.clear()
    this.wipeWet()
  }

  // ---------- drawing ----------
  private measure() {
    this.rect = this.o.host.getBoundingClientRect()
    const view = this.o.scroller.getBoundingClientRect()
    this.wetTop = Math.max(0, (view.top - this.rect.top) / this.k)
    const s = this.res()
    const h = Math.ceil(view.height / this.k)
    const w = Math.round(PAGE * s), hh = Math.round(h * s)
    if (this.wet.width !== w || this.wet.height !== hh) {
      this.wet.width = w
      this.wet.height = hh
      this.wet.style.height = `${h}px`
    }
    this.wet.style.top = `${this.wetTop}px`
    this.g.setTransform(s, 0, 0, s, 0, 0)
  }
  /** Height on the page that is in the middle of the view now. */
  middle() {
    this.measure()
    return this.wetTop + this.o.scroller.clientHeight / this.k / 2
  }
  private wipeWet() {
    this.g.save()
    this.g.setTransform(1, 0, 0, 1, 0, 0)
    this.g.clearRect(0, 0, this.wet.width, this.wet.height)
    this.g.restore()
  }
  private pos = (e: PointerEvent): [number, number] => [(e.clientX - this.rect.left) / this.k, (e.clientY - this.rect.top) / this.k]
  private mine(e: Event, pen: boolean, touch: boolean): boolean {
    const free = (e.target as Element).closest?.('.no-ink')
    // The Pencil draws along the ruler. Fingers and the mouse move it.
    if (free && !(pen && free.classList.contains('ruler-tool'))) return false
    if (pen) return inkOn.value || !settings.value.scribble
    return inkOn.value && (!touch || settings.value.finger)
  }

  private down = (e: PointerEvent) => {
    const pen = e.pointerType === 'pen', touch = e.pointerType === 'touch'
    if (pen) { sawPen(); this.lastPen = performance.now() }
    if (!this.mine(e, pen, touch)) return
    if (this.live || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    e.stopPropagation()
    this.o.host.setPointerCapture(e.pointerId)
    this.stopIt = false
    this.ring.style.display = 'none'
    if (tip.value) {
      tip.value = null
      this.stopIt = true
      return
    }
    // A pressed side button on other pens opens the tools. Apple Pencil's squeeze never reaches a web page.
    if (pen && e.button === 2) {
      this.stopIt = true
      tip.value = { x: e.clientX, y: e.clientY }
      return
    }
    this.measure()
    const [x, y] = this.pos(e)
    const t = tool.value
    const kind = t === 'eraser' || e.button === 5 ? 'erase' : t === 'lasso' ? 'lasso' : 'draw'
    this.sel.value = null
    this.live = { id: e.pointerId, kind, x0: x, y0: y, p: [], done: 0, tail: [], f: 0, long: 0, side: 0, before: this.layer.items, path: 0 }
    if (kind === 'draw') {
      this.wet.style.opacity = isBrush(t) ? String(styles.value[t].o) : '1'
      this.live.side = this.edge(x, y)
    } else this.wet.style.opacity = '1'
    this.sample(e)
    if (settings.value.holdTools && e.pointerType !== 'mouse')
      this.hold = window.setTimeout(() => {
        if (!this.live || this.live.long > 5) return
        this.cancel()
        this.stopIt = true
        tip.value = { x: e.clientX, y: e.clientY }
      }, 480)
  }
  private move = (e: PointerEvent) => {
    if (e.pointerType === 'pen') this.lastPen = performance.now()
    if (!this.live) return this.hover(e)
    if (e.pointerId !== this.live.id) return
    const all = e.getCoalescedEvents?.()
    for (const x of all?.length ? all : [e]) this.sample(x)
    this.flush()
  }
  private up = (e: PointerEvent) => {
    if (!this.live || e.pointerId !== this.live.id) return
    this.lastPen = performance.now()
    clearTimeout(this.hold)
    clearTimeout(this.still)
    const v = this.live
    this.live = undefined
    if (this.stopIt) return
    if (v.kind === 'draw') this.finish(v)
    else if (v.kind === 'erase') {
      if (this.layer.items !== v.before) this.commit({ before: v.before, after: this.layer.items, mod: [] })
      this.ring.style.display = 'none'
    } else this.pick(v)
    this.wipeWet()
  }
  private cancel() {
    if (this.live?.kind === 'erase') { this.layer.items = this.live.before; this.layer.dirty() }
    this.live = undefined
    this.wipeWet()
  }

  private hover(e: PointerEvent) {
    const pen = e.pointerType === 'pen'
    if (pen) sawPen()
    if (e.pointerType === 'touch' || !this.mine(e, pen, false) || tool.value === 'lasso') return void (this.ring.style.display = 'none')
    this.rect = this.o.host.getBoundingClientRect()
    this.showRing(...this.pos(e))
  }
  private showRing(x: number, y: number) {
    const t = tool.value
    const w = isBrush(t) ? Math.max(3, styles.value[t].w) : wipe.value * 2
    const s = this.ring.style
    s.display = 'block'
    s.width = s.height = `${w}px`
    s.translate = `${x - w / 2}px ${y - w / 2}px`
    s.background = isBrush(t) ? hue(styles.value[t].c) : ''
  }

  /** Which side of the ruler a stroke starts on, or 0 when it starts away from it. */
  private edge(x: number, y: number): number {
    const r = ruler.value
    if (!r) return 0
    const a = (r.a * Math.PI) / 180
    const v = -(x - r.x) * Math.sin(a) + (y - r.y) * Math.cos(a)
    return Math.abs(v) < RULER + 26 ? (v < 0 ? -1 : 1) : 0
  }
  private rule(x: number, y: number, w: number): [number, number] {
    const r = ruler.value!
    const a = (r.a * Math.PI) / 180
    const u = (x - r.x) * Math.cos(a) + (y - r.y) * Math.sin(a)
    const v = this.live!.side * (RULER + w / 2)
    return [r.x + u * Math.cos(a) - v * Math.sin(a), r.y + u * Math.sin(a) + v * Math.cos(a)]
  }

  private sample(e: PointerEvent) {
    const v = this.live!
    let [x, y] = this.pos(e)
    if (v.kind === 'erase') return this.erase(x, y)
    const t = tool.value
    const brush = isBrush(t) ? t : 'mono'
    if (v.side) [x, y] = this.rule(x, y, styles.value[brush].w)
    x -= v.x0
    y -= v.y0
    const n = v.p.length
    const dx = n ? x - v.p[n - 3] : 0, dy = n ? y - v.p[n - 2] : 0
    const far = Math.hypot(dx, dy)
    if (n && far < 0.6) return
    v.long += far
    if (v.long > 5) clearTimeout(this.hold)
    if (v.snap) {
      // A straightened line keeps following the tip. Other shapes stay as they are.
      if (v.snap.length === 6) { v.snap[3] = x; v.snap[4] = y }
      return
    }
    const tilt = e.pointerType === 'pen' ? 1 - ((e as any).altitudeAngle ?? 1.1) / (Math.PI / 2) : 0
    const f = factor(brush, e.pressure, tilt, Math.atan2(dy, dx))
    // Width changes are eased so pressure steps do not show as bumps.
    v.f = n ? v.f + (f - v.f) * Math.min(1, 0.25 + far * 0.05) : f
    if (n === 3) v.p[2] = v.f
    v.p.push(x, y, v.f)
    if (v.kind === 'draw' && far > 1.2) {
      clearTimeout(this.still)
      this.still = window.setTimeout(this.straighten, 600)
    }
  }
  private straighten = () => {
    const v = this.live
    if (!v || v.snap || v.side || v.long < 30) return
    v.snap = tidy(v.p)
    if (v.snap) this.flush()
  }
  private flush() {
    const v = this.live
    if (!v) return
    const g = this.g
    const t = tool.value
    if (v.kind === 'lasso') {
      this.wipeWet()
      g.beginPath()
      for (let i = 0; i < v.p.length; i += 3) g.lineTo(v.x0 + v.p[i], v.y0 + v.p[i + 1] - this.wetTop)
      g.setLineDash([6, 6])
      g.lineWidth = 1.6
      g.strokeStyle = '#8A8A86'
      g.stroke()
      g.setLineDash([])
      return
    }
    if (v.kind !== 'draw' || !isBrush(t)) return
    const s = styles.value[t]
    if (v.snap) {
      this.wipeWet()
      return paint(g, { ...this.make(v, v.snap), o: 1 }, -this.wetTop)
    }
    const n = v.p.length / 3
    if (n < 3 || n - 2 <= v.done) return
    const q = curve(v.p, Math.max(1.2, s.w * 0.22), v.done ? v.done + 1 : 0, false)
    v.done = n - 2
    const path = new Path2D()
    ribbon([...v.tail, ...q], s.w, path, v.tail.length)
    v.tail = q.slice(-3)
    g.save()
    g.translate(v.x0, v.y0 - this.wetTop)
    if (!evenWidth(t) && t !== 'pen' && t !== 'fountain') {
      // Clear first, then fill: overlapping pieces of a grainy stroke would otherwise get darker and darker.
      g.globalCompositeOperation = 'destination-out'
      g.fillStyle = '#000'
      g.fill(path)
      g.globalCompositeOperation = 'source-over'
    }
    g.fillStyle = fillOf(t, s.c)
    g.fill(path)
    g.restore()
  }
  private make(v: Live, p: Pts): Item {
    const t = tool.value as Item['t']
    const s = styles.value[t]
    return { i: uid(), t, c: s.c, w: s.w, o: s.o, x: v.x0, y: 0, ay: v.y0, p, box: bounds(p, s.w), k: this.size.length - 1 }
  }
  private finish(v: Live) {
    const a = this.make(v, v.snap ?? simplify(v.p, v.side ? 0.05 : 0.15))
    if (this.size[a.k] > FULL) { this.size.push(0); a.k++ }
    this.size[a.k] += a.p.length * 2.7 + 90
    this.anchor(a)
    this.swap([...this.layer.items, a])
    this.layer.stamp(a)
  }
  private erase(x: number, y: number) {
    this.showRing(x, y)
    const r = wipe.value
    let hit = false
    const next = this.layer.items.flatMap((a) => {
      const [x0, y0, x1, y1] = a.box
      const lx = x - a.x, ly = y - a.ay
      if (lx < x0 - r || lx > x1 + r || ly < y0 - r || ly > y1 + r) return [a]
      if (whole.value ? !touches(a.p, a.w, lx, ly, Math.min(r, 6)) : false) return [a]
      const left = whole.value ? [] : cut(a.p, a.w, lx, ly, r)
      if (!left) return [a]
      hit = true
      this.layer.dirtyItem(a)
      return left.map((p): Item => ({ ...a, i: uid(), p, box: bounds(p, a.w), path: undefined }))
    })
    if (hit) this.layer.items = next
  }
  private pick(v: Live) {
    if (v.p.length < 9) return
    const poly = v.p.map((n, i) => (i % 3 === 0 ? n + v.x0 : i % 3 === 1 ? n + v.y0 : 0))
    const items = this.layer.items.filter((a) => {
      let n = 0
      for (let i = 0; i < a.p.length; i += 3) if (inside(poly, a.x + a.p[i], a.ay + a.p[i + 1])) n++
      return n >= (a.p.length / 3) * 0.6
    })
    if (items.length) this.sel.value = { items, box: this.around(items) }
  }

  // ---------- fingers ----------
  private touch = (e: TouchEvent) => {
    const pen = [...e.changedTouches].some((t) => (t as any).touchType === 'stylus')
    if (pen) {
      if (this.mine(e, true, false)) e.preventDefault()
      return
    }
    // A palm that lands while the Pencil is working must not scroll the page.
    if ((this.live || performance.now() - this.lastPen < 400) && e.cancelable) return e.preventDefault()
    if (e.touches.length === 1) this.taps = { n: 0, t: performance.now(), moved: false, at: new Map() }
    for (const t of e.changedTouches) this.taps.at.set(t.identifier, t)
    this.taps.n = Math.max(this.taps.n, e.touches.length)
  }
  private lift = (e: TouchEvent) => {
    const s = this.taps
    for (const t of e.changedTouches) {
      const a = s.at.get(t.identifier)
      if (!a || Math.hypot(t.clientX - a.clientX, t.clientY - a.clientY) > 14) s.moved = true
    }
    if (e.touches.length || s.n < 2 || s.moved || performance.now() - s.t > 320) return
    if (s.n === 2) this.undo()
    else if (s.n === 3) this.redo()
    s.n = 0
  }
  /** A finger tap on the page while the Pencil layer covers it: put the cursor there. */
  private tap = (e: MouseEvent) => {
    if (performance.now() - this.lastPen < 700 || (inkOn.value && (settings.value.finger || !penSeen.value))) return
    inkOn.value = false
    this.cover.hidden = true
    this.o.tapped(e.clientX, e.clientY)
  }
  /** Typing ended, or the Pencil came near: ink takes the page back. */
  guard() {
    this.cover.hidden = !(inkOn.value || (penSeen.value && !settings.value.scribble))
  }
}
