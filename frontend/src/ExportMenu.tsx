import { useState, useEffect, useMemo } from 'react'
import { createPortal, flushSync } from 'react-dom'
import type { Workspace, ProjectState } from './domain.generated'
import type { Backup } from './storage'
import { Clipboard } from './BriefEditor'
import { exportBrief } from './exports'

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export function ExportMenu({
  view,
  state,
  backup,
}: {
  view: Workspace
  state: ProjectState
  backup: Backup
}) {
  const [quotes, setQuotes] = useState(false)
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    const begin = () => flushSync(() => setPrinting(true))
    const end = () => setPrinting(false)
    window.addEventListener('beforeprint', begin)
    window.addEventListener('afterprint', end)
    return () => {
      window.removeEventListener('beforeprint', begin)
      window.removeEventListener('afterprint', end)
    }
  }, [])
  const historical = state.version !== backup.state.version
  const doc = useMemo(
    () => exportBrief(view, state, historical, quotes),
    [view, state, historical, quotes],
  )
  return (
    <>
      <details
        className="exportmenu"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.currentTarget.open = false
            e.currentTarget.querySelector('summary')?.focus()
          }
        }}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
            e.currentTarget.open = false
        }}
      >
        <summary>Export ▾</summary>
        <nav>
          <h3>Brief · {doc.intro[0]}</h3>
          <label>
            <input type="checkbox" checked={quotes} onChange={(e) => setQuotes(e.target.checked)} />{' '}
            Include original quotations
          </label>
          <Clipboard text={doc.text} label="Copy complete brief" />
          <Clipboard text={doc.checklist} label="Copy deliverables checklist" />
          <Clipboard text={doc.message} label="Copy clarification message" />
          <Clipboard text={doc.summary} label="Copy scope-change summary" />
          <button
            onClick={() =>
              download(
                'fineprint-v' + state.version + '.md',
                doc.markdown,
                'text/markdown;charset=utf-8',
              )
            }
          >
            Download Markdown
          </button>
          <button onClick={() => window.print()}>Save PDF via print dialog</button>
          <hr />
          <button
            onClick={() =>
              download(
                'fineprint-backup-v' + backup.state.version + '.json',
                JSON.stringify(backup),
                'application/json',
              )
            }
          >
            Download project backup (.json)
          </button>
          <small>Full current project · includes original messages, draft and all revisions.</small>
        </nav>
      </details>
      {printing &&
        createPortal(
          <article className="printbrief">
            <small>FINEPRINT / PROJECT BRIEF</small>
            <h1>{view.project.title}</h1>
            {doc.intro.map((v) => (
              <p key={v}>{v}</p>
            ))}
            {doc.sections.map((s) => (
              <section key={s.heading}>
                <h2>{s.heading}</h2>
                <ul>
                  {s.items.map((item, i) => (
                    <li key={i}>
                      {item.body}
                      {item.citations.map((v, k) => (
                        <small key={k}>{v}</small>
                      ))}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </article>,
          document.body,
        )}
    </>
  )
}
