import type { ProjectState, Workspace } from './domain.generated'
import { indexTree } from './layout'

export type Prefs = {
  width: number
  panel: boolean
  full: boolean
  evidence: boolean
  review: boolean
  alternatives: boolean
  branches: string[]
  fold: string[] | null
  selected: string | null
  reply: string
  activeQuestion?: string
  questionVersion: number
}
export type Backup = {
  format: 'fineprint-project'
  version: 1
  state: ProjectState
  demo: boolean
  preferences: Prefs
}
export type Row = { id: string; token: string; updated: number; open: number; backup: Backup }
export type Session = { state: ProjectState; workspace: Workspace; row?: Row }
export const limit = 4 * 1024 * 1024
export const conflict = 'Changed or deleted in another tab. Export a backup before reopening.'
export const unavailable =
  'Local storage unavailable or full. Keep this tab open and export a backup.'
export function pack(state: ProjectState, demo: boolean, preferences: Prefs): Backup {
  return { format: 'fineprint-project', version: 1, state, demo, preferences }
}
export function serialize(data: Backup) {
  const text = JSON.stringify(data)
  if (new Blob([text]).size > limit) throw Error('Project exceeds the 4 MiB recovery limit.')
  return text
}
export async function validate(text: string) {
  if (new Blob([text]).size > limit) throw Error('Backup exceeds 4 MiB.')
  const response = await fetch('/scope/open', {
    signal: AbortSignal.timeout(115000),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: text,
  })
  if (response.status === 429 || response.status >= 500)
    throw Error('Project validation is temporarily unavailable. Keep your backup and retry shortly.')
  if (!response.ok)
    throw Error('Invalid or incompatible Fineprint backup. Check version, file size and evidence.')
  const { backup, workspace } = (await response.json()) as { backup: Backup; workspace: Workspace }
  indexTree(workspace)
  return { backup, workspace }
}
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('fineprint', 1)
    req.onupgradeneeded = (e) => {
      if (e.oldVersion === 0) req.result.createObjectStore('projects', { keyPath: 'id' })
      else req.transaction?.abort()
    }
    req.onerror = req.onblocked = () => reject(Error(unavailable))
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close()
      resolve(req.result)
    }
  })
}
async function transaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void, fail: (message: string) => void) => void,
): Promise<T> {
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('projects', mode, {
        durability: mode === 'readwrite' ? 'strict' : 'default',
      })
      let result: T
      let problem = unavailable
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(Error(problem))
      work(
        tx.objectStore('projects'),
        (value) => {
          result = value
        },
        (msg) => {
          problem = msg
          tx.abort()
        },
      )
    })
  } finally {
    db.close()
  }
}
export function list() {
  return transaction<Row[]>('readonly', (s, done) => {
    const r = s.getAll()
    r.onsuccess = () => done(r.result.sort((a, b) => b.updated - a.updated))
  })
}
export function read(id: string) {
  return transaction<Row | undefined>('readonly', (s, done) => {
    const r = s.get(id)
    r.onsuccess = () => done(r.result)
  })
}
export async function write(data: Backup, open: number, prior?: Row) {
  serialize(data)
  const id = data.state.project.id
  const row: Row = { id, updated: Date.now(), open, backup: data, token: crypto.randomUUID() }
  return transaction<Row>('readwrite', (s, done, fail) => {
    const r = s.get(id)
    r.onsuccess = () => {
      const old: Row | undefined = r.result
      if (
        (old && !prior) ||
        old?.token !== prior?.token ||
        (old && old.backup?.state?.version > data.state.version)
      )
        return fail(conflict)
      try {
        s.put(row)
        done(row)
      } catch {
        fail(unavailable)
      }
    }
  })
}
export function remove(row?: Row) {
  return transaction<void>('readwrite', (s, done, fail) => {
    if (!row) {
      s.clear()
      done()
      return
    }
    const r = s.get(row.id)
    r.onsuccess = () => {
      if (r.result?.token !== row.token) return fail(conflict)
      s.delete(row.id)
      done()
    }
  })
}
export async function load(row: Row): Promise<Session> {
  const { backup, workspace } = await validate(serialize(row.backup))
  if (row.id !== backup.state.project.id) throw Error('Invalid saved identity.')
  return { state: backup.state, workspace, row: { ...row, backup } }
}
export function rename(data: Backup, title: string, copy = false): Backup {
  const project = {
    title: Array.from(title).slice(0, 80).join(''),
    id: copy ? 'project:' + crypto.randomUUID() : data.state.project.id,
  }
  const preferences = data.preferences
  return {
    ...data,
    state: { ...data.state, project },
    preferences: {
      ...preferences,
      selected: preferences.selected === data.state.project.id ? project.id : preferences.selected,
      fold: preferences.fold?.map((i) => (i === data.state.project.id ? project.id : i)) ?? null,
    },
  }
}
