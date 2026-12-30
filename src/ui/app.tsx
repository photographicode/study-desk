import { effect } from '@preact/signals'
import type { ComponentType } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { authError, goToGoogle, phase, takeNext } from '../auth'
import { LOCAL } from '../config'
import { connect, party, ready, route, settings, startRouter, toast } from '../state'
import { saveError, saving } from '../store'
import { applyTheme } from '../theme'
import { Button, Icon } from './bits'
import { BreakScreen, BreakStrip, rest } from './break'
import { Party } from './party'
import { Today } from './today'

/** Heavy pages load only when they are opened. */
const pages: Record<string, () => Promise<{ default: ComponentType }>> = {
  plan: () => import('./plan'),
  notes: () => import('./notes'),
  note: () => import('../note/page'),
  calendar: () => import('./calendar'),
  brain: () => import('./brain'),
  cards: () => import('./cards'),
  settings: () => import('./settings'),
  pencil: () => import('../ink/check'),
}
const loaded: Record<string, ComponentType> = { today: Today }

const TABS: [string, string][] = [['today', 'Today'], ['plan', 'Plan'], ['notes', 'Notes'], ['calendar', 'Calendar'], ['brain', 'Brain'], ['settings', 'Settings']]
const parent: Record<string, string> = { note: 'notes', cards: 'today', pencil: 'settings' }

function Page({ name }: { name: string }) {
  const [, redraw] = useState(0)
  const [bad, setBad] = useState('')
  const Now = loaded[name]
  useEffect(() => {
    if (loaded[name]) return
    pages[name]().then((m) => { loaded[name] = m.default; redraw((n) => n + 1) }, (e) => setBad(String(e.message)))
  }, [name])
  if (bad) return <main class="page"><h1>This page did not load</h1><p>Check your connection, then open it again.</p><p class="soft">{bad}</p><Button onClick={() => location.reload()}>Reload</Button></main>
  return Now ? <Now /> : <main class="page" aria-busy="true" />
}

function Shell() {
  const name = pages[route.value[0]] || loaded[route.value[0]] ? route.value[0] : 'today'
  const tab = parent[name] ?? name
  return (
    <div class={`shell strip-${settings.value.strip}`} data-page={name}>
      <nav aria-label="Main">
        <b class="brand">Study desk</b>
        {TABS.map(([id, t]) => <a href={`#/${id}`} class={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined}><Icon n={id} /><span>{t}</span></a>)}
        <small aria-live="polite" class={saveError.value ? 'bad' : ''}>
          {LOCAL ? 'Test copy, this device only' : saveError.value ? `Not saved: ${saveError.value}` : saving.value ? (navigator.onLine ? 'Saving' : 'Offline. Saved on this device') : 'All saved'}
        </small>
      </nav>
      {ready.value ? <Page key={name} name={name} /> : <main class="page" aria-busy="true" />}
      <BreakStrip />
    </div>
  )
}

function Door() {
  return (
    <div class="door">
      <div>
        <h1>Study desk</h1>
        <p>A private desk with one owner. Sign in with the owner's Google account to open it.</p>
        <button type="button" class="btn strong" onClick={() => goToGoogle()}>Sign in with Google</button>
        {authError.value && <p role="alert" class="bad">{authError.value}</p>}
      </div>
    </div>
  )
}

export function App() {
  useEffect(() => {
    applyTheme()
    startRouter()
    let on = false
    return effect(() => {
      if (phase.value !== 'in' || on) return
      on = true
      connect()
      const next = takeNext()
      // Fetch the other pages once things are quiet, so they open at once and also offline.
      setTimeout(() => Object.values(pages).forEach((load) => load().catch(() => {})), 5000)
      if (next) import('./calendar').then((m) => m.resume(next))
    })
  }, [])
  if (phase.value === 'loading') return <div class="door" aria-busy="true" />
  if (phase.value === 'out') return <Door />
  return (
    <>
      <Shell />
      {rest.value && <BreakScreen />}
      {party.value && <Party />}
      {toast.value && (
        <div class="toast glass" role="status">
          {toast.value.t}
          {toast.value.undo && <button type="button" onClick={() => { toast.value!.undo!(); toast.value = null }}>Undo</button>}
        </div>
      )}
    </>
  )
}
