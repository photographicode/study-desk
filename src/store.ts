import type { Firestore } from 'firebase/firestore'
import { signal } from '@preact/signals'

export type Doc = Record<string, any>
/** Marks a field for removal inside `patch`. */
export const DEL = Symbol('delete')

export interface Store {
  watch(id: string, cb: (doc: Doc | undefined) => void): () => void
  get(id: string): Promise<Doc | undefined>
  put(id: string, doc: Doc): Promise<void>
  /** Merges nested fields; other fields stay as they are. */
  patch(id: string, part: Doc): Promise<void>
  del(id: string): Promise<void>
  all(): Promise<Record<string, Doc>>
}

const isMap = (v: unknown): v is Doc => !!v && typeof v === 'object' && !Array.isArray(v)

export function merge(base: Doc, part: Doc): Doc {
  const out = { ...base }
  for (const [k, v] of Object.entries(part)) {
    if (v === DEL) delete out[k]
    else out[k] = isMap(v) ? merge(isMap(out[k]) ? out[k] : {}, v) : v
  }
  return out
}

export function localStore(): Store {
  const key = 'study-desk:'
  const subs = new Map<string, Set<(d: Doc | undefined) => void>>()
  const read = (id: string): Doc | undefined => JSON.parse(localStorage.getItem(key + id) ?? 'null') ?? undefined
  const write = (id: string, doc?: Doc) => {
    if (doc) localStorage.setItem(key + id, JSON.stringify(doc))
    else localStorage.removeItem(key + id)
    subs.get(id)?.forEach((cb) => cb(doc))
  }
  return {
    watch(id, cb) {
      if (!subs.has(id)) subs.set(id, new Set())
      subs.get(id)!.add(cb)
      cb(read(id))
      return () => subs.get(id)!.delete(cb)
    },
    get: async (id) => read(id),
    put: async (id, doc) => write(id, doc),
    patch: async (id, part) => write(id, merge(read(id) ?? {}, part)),
    del: async (id) => write(id),
    all: async () =>
      Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith(key)).map((k) => [k.slice(key.length), JSON.parse(localStorage[k])])),
  }
}

export async function cloudStore(db: Firestore, uid: string): Promise<Store> {
  const f = await import('firebase/firestore')
  const col = f.collection(db, 'users', uid, 'd')
  const ref = (id: string) => f.doc(col, id)
  const swap = (v: any): any => (v === DEL ? f.deleteField() : isMap(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v)
  // A write resolves only when the server has it, so offline it stays pending while the local copy is already safe.
  const sent = (p: Promise<void>) => {
    saving.value++
    return p.catch((e) => { saveError.value = String(e?.message ?? e); throw e }).finally(() => saving.value--)
  }
  return {
    watch: (id, cb) => f.onSnapshot(ref(id), (s) => cb(s.data()), (e) => (saveError.value = e.message)),
    get: async (id) => (await f.getDoc(ref(id))).data(),
    put: (id, doc) => sent(f.setDoc(ref(id), doc)),
    patch: (id, part) => sent(f.setDoc(ref(id), swap(part), { merge: true })),
    del: (id) => sent(f.deleteDoc(ref(id))),
    all: async () => Object.fromEntries((await f.getDocs(col)).docs.map((d) => [d.id, d.data()])),
  }
}

/** Writes still on their way to the server. */
export const saving = signal(0)
export const saveError = signal('')

let current: Store
export const setStore = (s: Store) => (current = s)
export const store = () => current
