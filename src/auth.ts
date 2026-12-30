import { signal } from '@preact/signals'
import type { User } from 'firebase/auth'
import { calendarScope, firebase, googleClientId, LOCAL } from './config'
import { cloudStore, localStore, setStore } from './store'

export type Phase = 'loading' | 'out' | 'in'
export const phase = signal<Phase>('loading')
export const authError = signal('')
let user: User | undefined

const K = { state: 'study-desk/state', token: 'study-desk/token', next: 'study-desk/next' }

/**
 * Full-page trip to Google and back. No pop-up window and no third-party cookies,
 * because Safari on iPad blocks both in some cases.
 */
export function goToGoogle(next = '') {
  const state = crypto.randomUUID()
  localStorage.setItem(K.state, state)
  localStorage.setItem(K.next, next)
  const q = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: location.origin + import.meta.env.BASE_URL,
    response_type: 'token',
    scope: `openid email ${calendarScope}`,
    include_granted_scopes: 'true',
    state,
  })
  const google = user?.providerData.find((p) => p.providerId === 'google.com')?.uid
  if (google) q.set('login_hint', google)
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q)
}

export type Token = { t: string; until: number; calendar: boolean }

/** Reads Google's answer from the address bar and cleans it away. */
export function readAnswer(hash: string, wanted: string | null, now: number): Token | string | undefined {
  const p = new URLSearchParams(hash.replace(/^#/, ''))
  if (!p.has('access_token') && !p.has('error')) return
  if (!wanted || p.get('state') !== wanted) return 'Sign-in did not come from this page. Please try again.'
  if (p.has('error')) return p.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : `Google said: ${p.get('error')}`
  return { t: p.get('access_token')!, until: now + (Number(p.get('expires_in')) - 60) * 1000, calendar: (p.get('scope') ?? '').includes(calendarScope) }
}

/** A Google token that can still write to the calendar, or undefined when permission must be renewed. */
export function calendarToken(): string | undefined {
  const t: Token | null = JSON.parse(sessionStorage.getItem(K.token) ?? 'null')
  return t && t.calendar && t.until > Date.now() ? t.t : undefined
}

/** What the person was doing before the trip to Google. Read once. */
export function takeNext(): string {
  const n = localStorage.getItem(K.next) ?? ''
  localStorage.removeItem(K.next)
  return n
}

export async function start() {
  if (LOCAL) {
    setStore(localStore())
    phase.value = 'in'
    return
  }
  const answer = readAnswer(location.hash, localStorage.getItem(K.state), Date.now())
  if (answer) {
    localStorage.removeItem(K.state)
    history.replaceState(null, '', location.pathname)
    if (typeof answer === 'string') authError.value = answer
    else sessionStorage.setItem(K.token, JSON.stringify(answer))
  }
  const [{ initializeApp }, a, f] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')])
  const app = initializeApp(firebase)
  const auth = a.initializeAuth(app, { persistence: a.indexedDBLocalPersistence })
  const db = f.initializeFirestore(app, { localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }) })
  await auth.authStateReady()
  if (answer && typeof answer !== 'string') {
    try {
      await a.signInWithCredential(auth, a.GoogleAuthProvider.credential(null, answer.t))
    } catch (e: any) {
      authError.value = e.code === 'auth/admin-restricted-operation' ? 'This desk belongs to someone else.' : `Sign-in failed: ${e.message}`
    }
  }
  if (!auth.currentUser) {
    phase.value = 'out'
    return
  }
  user = auth.currentUser
  setStore(await cloudStore(db, user.uid))
  signOutNow = async () => {
    await a.signOut(auth)
    sessionStorage.removeItem(K.token)
    await f.terminate(db)
    await f.clearIndexedDbPersistence(db)
    location.replace(import.meta.env.BASE_URL)
  }
  phase.value = 'in'
}

/** Signs out and wipes the copy of the notes kept on this device. */
export let signOutNow = async () => {}
