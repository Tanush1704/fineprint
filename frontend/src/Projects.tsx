import { useEffect, useState } from 'react'
import {
  type Row,
  type Session,
  limit,
  list,
  load,
  read,
  remove,
  rename,
  serialize,
  unavailable,
  validate,
  write,
} from './storage'

export function Projects({
  start,
  enter,
}: {
  start: () => void
  enter: (project: Session) => void
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const refresh = () =>
    list()
      .then(setRows)
      .catch(() => setError(unavailable))
  useEffect(() => {
    void refresh()
    window.addEventListener('focus', refresh)
    const channel =
      typeof BroadcastChannel === 'function' ? new BroadcastChannel('fineprint-projects') : null
    if (channel) channel.onmessage = () => void refresh()
    return () => {
      channel?.close()
      window.removeEventListener('focus', refresh)
    }
  }, [])
  async function perform(job: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await job()
      if (typeof BroadcastChannel === 'function') {
        const c = new BroadcastChannel('fineprint-projects')
        c.postMessage('refresh')
        c.close()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : unavailable)
    } finally {
      await refresh()
      setBusy(false)
    }
  }
  async function importFile(file: File) {
    if (file.size > limit) throw Error('Backup exceeds 4 MiB.')
    let { backup, workspace } = await validate(
      new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()),
    )
    if (await read(backup.state.project.id)) {
      if (!confirm('This project already exists. Import as an independent copy?')) return
      backup = rename(backup, backup.state.project.title.slice(0, 69) + ' (imported)', true)
      workspace = (await validate(serialize(backup))).workspace
    }
    const row = await write(backup, workspace.open_decisions)
    enter({ row, state: backup.state, workspace })
  }
  const filtered = rows.filter(
    (row) =>
      !query ||
      String(row.backup?.state?.project?.title ?? '')
        .toLocaleLowerCase()
        .includes(query.toLocaleLowerCase()),
  )
  return (
    <main className="library">
      <div className="libtop">
        <h1>Projects</h1>
        <button className="primary" onClick={start}>
          ＋ New project
        </button>
      </div>
      <div className="libtop">
        <input
          type="search"
          aria-label="Search projects"
          placeholder="Search projects"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="import">
          Import backup
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void perform(() => importFile(f))
            }}
          />
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      <small>Recently updated · This browser</small>
      {filtered.map((row) => {
        const title =
          typeof row.backup?.state?.project?.title === 'string'
            ? row.backup.state.project.title
            : ''
        return (
          <div key={row.id} className="projectrow">
            <button
              className="openproject"
              disabled={busy || !title}
              onClick={() =>
                perform(async () => {
                  const current = await read(row.id)
                  if (!current) throw Error('Project deleted.')
                  enter(await load(current))
                })
              }
            >
              <strong>{title || 'Unreadable project'}</strong>
              <small>
                {row.backup?.demo ? 'Synthetic demo · ' : ''}
                {new Date(row.updated).toLocaleString()} · {row.open} open
              </small>
            </button>
            <details className="project-actions">
              <summary aria-label="Project actions">•••</summary>
              <div className="actions">
                <button
                  disabled={busy || !title}
                  onClick={() =>
                    perform(async () => {
                      const name = prompt('Project title', title)?.trim()
                      if (name) {
                        if (name.length > 80) throw Error('Use up to 80 characters.')
                        await write(rename(row.backup, name), row.open, row)
                      }
                    })
                  }
                >
                  Rename
                </button>
                <button
                  disabled={busy || !title}
                  onClick={() =>
                    perform(async () => {
                      const data = rename(row.backup, title.slice(0, 73) + ' (copy)', true)
                      await validate(serialize(data))
                      await write(data, row.open)
                    })
                  }
                >
                  Duplicate
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Delete “' + title + '” and all its local history?'))
                      void perform(() => remove(row))
                  }}
                >
                  Delete
                </button>
              </div>
            </details>
          </div>
        )
      })}
      {!filtered.length && (
        <p>{query ? 'No matching projects.' : 'Create your first project or import a backup.'}</p>
      )}
      <p className="privacy">
        Projects live in this browser without encryption. Clearing browser data may remove them.
        Download a JSON backup for manual recovery. AI analysis sends relevant text to the
        configured external provider.
      </p>
      <button
        disabled={busy || !rows.length}
        onClick={() => {
          if (
            confirm(
              'Clear ALL Fineprint projects, drafts and history from this browser? This cannot be undone.',
            )
          )
            void perform(() => remove())
        }}
      >
        Clear all local projects
      </button>
    </main>
  )
}
