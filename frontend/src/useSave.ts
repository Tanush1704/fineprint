import { useEffect, useRef, useState } from 'react'
import { type Backup, type Row, write, read, conflict, unavailable } from './storage'

// Serialize transactions within this tab. The store compares the last committed token across tabs.
export function useSave(data: Backup, open: number, initial?: Row) {
  const failed = useRef(false)
  const saved = useRef(initial)
  const queue = useRef(Promise.resolve())
  const last = useRef(initial?.backup.state)
  const timer = useRef<number>(undefined)
  const seq = useRef(0)
  const pending = useRef<(() => void) | null>(null)
  const [status, setStatus] = useState(initial ? 'Saved locally' : 'Saving…')
  const [retry, setRetry] = useState(0)
  const id = data.state.project.id
  const json = JSON.stringify(data.preferences)
  const state = data.state
  useEffect(() => {
    const check = async () => {
      await queue.current
      const row = saved.current
      if (!row) return
      try {
        if ((await read(id))?.token !== row.token && saved.current === row) setStatus(conflict)
      } catch {
        setStatus(unavailable)
      }
    }
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('fineprint-projects') : null
    if (channel) channel.onmessage = () => void check()
    const flush = () => pending.current?.()
    window.addEventListener('pagehide', flush)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', flush)
    return () => {
      channel?.close()
      window.removeEventListener('focus', check)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [id])
  useEffect(() => {
    if (!seq.current && initial && json === JSON.stringify(initial.backup.preferences)) {
      seq.current++
      return
    }
    const current = ++seq.current
    const immediate = state !== last.current
    last.current = state
    setStatus('Saving…')
    const save = () => {
      if (!pending.current) return
      pending.current = null
      clearTimeout(timer.current)
      queue.current = queue.current.then(async () => {
        try {
          saved.current = await write(data, open, saved.current)
          failed.current = false
          if (typeof BroadcastChannel === 'function') {
            const channel = new BroadcastChannel('fineprint-projects')
            channel.postMessage(id)
            channel.close()
          }
          if (seq.current === current) setStatus('Saved locally')
        } catch (e) {
          failed.current = true
          if (seq.current === current)
            setStatus(e instanceof Error && e.message === conflict ? conflict : unavailable)
        }
      })
    }
    pending.current = save
    if (immediate) save()
    else timer.current = window.setTimeout(save, 300)
    return () => clearTimeout(timer.current)
  }, [state, json, open, retry, id])
  return {
    status,
    retry: () => setRetry((n) => n + 1),
    flush: async () => {
      pending.current?.()
      await queue.current
      return !failed.current
    },
  }
}
