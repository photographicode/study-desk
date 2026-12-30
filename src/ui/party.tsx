import { useEffect, useRef } from 'preact/hooks'
import { party, settings } from '../state'
import { TONES } from '../theme'
import { Button } from './bits'

/** Confetti runs once for about two seconds, then the canvas goes away. */
export function Party() {
  const ref = useRef<HTMLCanvasElement>(null)
  const p = party.value!
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const g = c.getContext('2d')!
    const w = (c.width = innerWidth)
    const h = (c.height = innerHeight)
    const tones = [...Object.values(TONES), getComputedStyle(document.documentElement).color]
    const bits = Array.from({ length: 130 }, (_, i) => {
      const side = i % 2
      return { x: side ? w : 0, y: h * 0.72, vx: (side ? -1 : 1) * (0.25 + Math.random() * 0.85) * w * 0.9, vy: -(0.7 + Math.random() * 0.8) * h * 1.1, r: Math.random() * 6, s: (Math.random() - 0.5) * 14, z: 6 + Math.random() * 9, k: tones[i % tones.length], round: i % 5 === 0 }
    })
    const t0 = performance.now()
    let raf = requestAnimationFrame(function draw(now) {
      const t = (now - t0) / 1000
      g.clearRect(0, 0, w, h)
      if (t > 2.6) return
      g.globalAlpha = Math.min(1, (2.6 - t) * 2)
      for (const b of bits) {
        const drag = (1 - Math.exp(-1.6 * t)) / 1.6
        g.save()
        g.translate(b.x + b.vx * drag, b.y + b.vy * drag + 0.5 * h * 0.95 * t * t)
        g.rotate(b.r + b.s * t)
        g.fillStyle = b.k
        if (b.round) { g.beginPath(); g.arc(0, 0, b.z / 2, 0, 7); g.fill() }
        else { g.scale(1, Math.cos(b.s * t * 1.3)); g.fillRect(-b.z / 2, -b.z / 4, b.z, b.z / 2) }
        g.restore()
      }
      raf = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(raf)
  }, [p])
  const calm = settings.value.cool || matchMedia('(prefers-reduced-motion: reduce)').matches
  return (
    <dialog class="party" ref={(d) => { if (d && !d.open) d.showModal() }} aria-label={p.t} onClose={() => (party.value = null)}>
      {!calm && <canvas ref={ref} aria-hidden="true" />}
      <div class="party-card glass">
        <h2>{p.t}</h2>
        {p.d && <p>{p.d}</p>}
        <Button strong onClick={() => (party.value = null)}>Keep going</Button>
      </div>
    </dialog>
  )
}
