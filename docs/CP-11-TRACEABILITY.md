# BriefReady traceability

Baseline is the supplied mandatory functionality list, the team's Round 1 submission and PRODUCT.md. The public [organiser page](https://wecodecoders.in/events/hackthefuture) gives event rules. The original private organiser statement was unavailable for a separate line-by-line check. Paths under app and src refer to backend/app and frontend/src respectively.

| Commitment | Implementation and files | Evidence | Limit |
| --- | --- | --- | --- |
| Paste request and follow-ups | Composer and immutable messages in src/main.tsx, app/domain.py, app/redline.py | e2e/redline.pw.ts, CP-08 | Manual paste, no identity guarantee |
| Extract deliverables, features, constraints, dates, responsibilities, exclusions, quantities | app/analysis.py, app/compound.py, app/on_record.py | CP-02, CP-05.1, CP-11 cohort, test_readiness.py | Conditional and mixed messages can be held. Defined category support does not imply automatic confirmation |
| Confirmed, Unclear, Missing and conflicts | app/on_record.py, app/scope.py, src/Tree.tsx | test_on_record.py, test_scope.py, CP-11 events and membership | Implicit gaps can be missed |
| Exact quotes and On Record semantic review | app/analysis.py, app/on_record.py, src/evidence.ts | test_compound.py, CP-03, CP-11 quotation counts | Unresolved spans withheld. Missing items have no invented proof. Language coverage is narrow |
| Prioritised concise questions, explanation, reordering and copy | app/scope.py, src/main.tsx, src/brief.ts | test_scope.py, e2e/refine.pw.ts | Custom ordering is supported by the backend only. Human reviews can remain separate from questions |
| Editable live brief, confirmed checklist, unresolved markers, copy | app/edit.py, src/BriefEditor.tsx, src/brief.ts | CP-06, e2e/brief.pw.ts, ten CP-11 edits | Material changes require fresh support |
| Split View, Other, context, compatible and exclusive alternatives | app/split.py, src/Split.tsx | CP-07, test_split.py, CP-11 recheck | Provider output may be rejected. Manual proposals stay unconfirmed |
| Redline, coded and free replies, stale references and review | app/redline.py, src/Redline.tsx | test_redline.py, e2e/redline.pw.ts, CP-08 | Multiple or ambiguous mappings can require another message |
| Scope Ripple, pruning, inactive choices, revision history and restore | app/scope.py, app/domain.py, app/redline.py | test_scope.py, CP-10 and CP-11 snapshots | Depends on recorded graph relationships |
| Botanical tree, labels, keyboard, pan, zoom, fit, responsive brief and document | src/Tree.tsx, src/layout.ts, src/main.tsx, src/style.css | CP-10 five sizes, e2e/tree.pw.ts and refine.pw.ts | Physical touch and screen reader validation outstanding |
| Local save, recover, reset, portable backup, export and print | src/storage.ts, src/useSave.ts, src/Projects.tsx, src/exports.ts, app/portable.py | CP-09, e2e/projects.pw.ts | Device-local, unencrypted, bounded history payloads |
| Human control, privacy, model failure, key isolation and abuse limits | app/access.py, app/providers.py, app/main.py, src/main.tsx | CP-11-SECURITY.md, test_analysis.py, test_readiness.py | Private deployment gate still needs real infrastructure |
| Accuracy, human evaluation and impact | backend/evaluation, backend/cp11_eval.py, CP-11-USER-TEST.md | CP-11-VERIFICATION.md | Two-reviewer adjudication, interviews, five paired tests and time savings pending |
| Team attribution, disclosures and submission | DISCLOSURES.md, Git history, README.md | CP-11 verification | Team must verify individual contributions, official checklist and live access before submission |
