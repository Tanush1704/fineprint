# Workspace direction

Use Minimal Willow Bakery Decision Tree as the primary composition and the botanical Fineprint reference for leaf silhouettes and panel resizing. The examples illustrate layout only. A green example in a picture never establishes scope.

- Warm ivory canvas, restrained forest green controls, fine dividers, compact sans-serif labels and serif wordmark. Header carries project breadcrumb, open decision count and Copy brief.
- Below the header place Tree / Document, Show alternatives and Fit to view, followed by a collapsible original request. Document expands the same brief to full reading width.
- Give the tree roughly 70% of desktop width. Grow a single labelled trunk upward from the bottom centre. Draw thin tapering curved SVG branches with generous negative space. Small leaf-shaped targets carry short adjacent readable labels. Avoid boxes, connector grids and heavy decorative trunks.
- Use green with a check for confirmed, amber with a question mark for unclear or a hollow ring for missing, grey with a dash for inactive and red with a warning for conflicts. Give each an accessible text status. Conflict and inactivity are overlays on the underlying decision state.
- Pan the canvas, zoom with controls or gestures, fit visible content and expand individual branches. Keep labels clear of one another, preserve focus and minimise movement during relayout. Selecting a leaf highlights the matching brief entry and source excerpt. Expose alternatives on demand with practical differences and review actions.
- The right panel resizes and collapses. Brief and Evidence tabs expose editing, confirmed checklist, open decisions and verbatim excerpts with origin and revision. Keep selected item in sync both ways.
- Reserve a compact row for the next question and copy action. Keep the reply composer and Review reply accessible during navigation. Show pending changes at affected branches with approve, reject and undo controls.
- On narrow screens offer a collapsible panel and document access without obscuring the composer. Provide keyboard navigation, visible focus, labelled controls, generous hit areas independent of leaf size, readable contrast and reduced motion. Never depend on colour or hover alone.

## CP-05 implementation

The initial screen pairs the real request form with separate, labelled synthetic examples. In the workspace the inspector starts at 30% and resizes between 23% and 49%. At 750 CSS pixels and below it opens as a dismissible sheet. Close it to restore access to the bottom controls. Brief and Evidence are read-only. Document controls are deferred and the reply row is disabled.

The CSS palette uses paper #F8F6EE, forest #31543C and darker amber for contrast. Hollow green junctions represent projected categories. Dashed amber plus leaves represent proposed options. The small circular controls after labels toggle existing children. Long labels end at grapheme boundaries with full text in accessible names and the inspector. The initial layout folds deep or crowded levels to preserve type size. Explicit fit can shrink a fully expanded graph. Selection and Scope Ripple emphasise existing paths without adding unrelated edges.

## CP-05.1 refinement

A tapered trunk narrows from 5.6 to 2 SVG units. Side branches thin with depth. Leaves have pointed tips and curved shoulders. Labels use regular 14px Arial measured with matching canvas metrics and a wider desktop allowance. Project areas group related leaves where supported. Hollow headings express structure only. The inspector retains the full claim and source quotation. The header and Open decisions section use the same distinct decision set. Needs review is separate.

## CP-06 editorial workspace

Tree and Document share an inline editor and one selected requirement. A pencil opens the wording field. Enter saves and Escape cancels. Selecting an item reveals evidence and expands its tree path. Show in brief returns to the matching row. Document uses a centred reading column, serif headings and subtle rules. Its evidence panel is dismissible. On phones close the sheet to see the full canvas. The checklist is a disclosure. Pending sections carry a visible To be confirmed label and copied rows repeat it individually.

## Split View in the evidence inspector

Grow outlined proposal leaves under the selected decision. A star and text identify a preference. Grey keeps inactive options visible for reconsideration. Keep the existing status palette and use the underlying requirement weight to stabilise branch placement. Reveal one decision at a time or use the global alternatives control. The inspector stacks scope differences and discloses responsibilities, dependencies and follow-ups on demand. Keep keyboard actions and explicit relationship labels available without hover. Show outdated suggestions in history and omit them from current preferences.

## CP-08 Redline

The reply field uses the existing strip below the tree. A version selector appears for numbered answers. The inspector adds Redline alongside Brief and Evidence. It shows the original message, previous wording, proposed passage, review status and a disclosure for direct and potential consequences. Keep the decision label on the parent and the approved choice on its leaf. Use the existing green selection and grey inactive styles with short colour transitions only when motion is allowed. A historical version has a return control, read-only views and explicit restoration as a new revision.

## CP-09 · Project navigation and print

Keep the original paste form as the entry point. Projects opens an editorial list with search, recent timestamps, open counts and compact management actions. The workspace header carries the breadcrumb, transaction status and export disclosure. Failure feedback stays visible while the working copy is available. Use the existing tree geometry and panel proportions. Print uses a dedicated A4 article with a revision heading, serif section headings, source references and no application controls.

## CP-10 workspace

Keep the desktop tree and brief near 70/30. Give the crown room above the root, soften branch tips and fit using measured text. Pair leaf colour with status symbols, dashed inactive paths and a selection ring. Preserve long wording in accessible names and evidence. Arrow keys move between visible nodes and Home fits the tree. Allow dragging from a leaf without accidentally selecting it.

At 900 CSS pixels and below, switch between Tree and Document and open detail in a dismissible sheet. Keep exact evidence above interpretation controls. Keep questions and reply together, with ranking context on demand. Use a checklist, explicit edit controls and compact print spacing with evidence references.

## CP-11.2 · Graphite / Living Light

For visual review, the graphite screen theme supersedes the ivory workspace. Print remains light. Enter the project through the canvas, open one summary at a time and inspect selected requirements on demand. Use the bottom question and reply controls without opening the brief. A blue path shows interaction or impact, while mint checks, amber questions, coral conflicts and slate proposals communicate status. The layout draws only projected paths and nodes. It never asks for new scope to fill space.

## CP-11.3 · Living tree review branch

Project scope uses a collapsible left rail with one accordion open at a time. The rail scrolls independently and becomes a drawer at 900px. Its rows use existing project areas or requirement categories. A heading filters emphasis without touching the camera. Nodes start expanded unless a saved manual fold applies. Inactive and unrequested interpretations retain their visibility rules. Below 650px of canvas width, use an indented rising tree with vertical scrolling when needed. Fit to view gives a full overview.

A stationary, invisible 22px target follows each resting curve. The closest curve wins at overlapping targets. The visible limb and its endpoint lift together. Status is encoded separately from the path highlight. Requirement parents keep their status and fold control, while project-area nodes use neutral junctions.
