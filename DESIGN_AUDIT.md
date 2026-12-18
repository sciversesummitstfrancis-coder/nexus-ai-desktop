# NEXUS AI — Design Audit (COMMAND refinement)

## Verdict
The current build is consistent but reads as a component-library composition: repeated eyebrow + heading + card patterns, pill badges, icon boxes, symmetric KPI grids, and boxed chat messages. The acid-lime identity is good; its application is too literal (large filled buttons, filled progress surfaces).

## Remove
- Filled acid-lime primary buttons — lime becomes a signal, not a surface.
- Card wrappers around every content region (settings, models, admin, system, library).
- Uppercase pill badges used as decoration rather than status.
- Icon-in-a-box before every section heading.
- Four-equal-column symmetric KPI card grids.
- Boxed user-message bubbles; boxed assistant transcript columns.
- The rounded composer container; conventional ChatGPT-shaped input pill.
- Border on every list row and repeated micro-label above every block.

## Retain
- Signal-lime accent, graphite/charcoal neutral surfaces, zero blur, zero gradients.
- Command rail, numbered navigation, keyboard-first affordances (⌘K / ⌘N).
- Threaded transcript structure with grouped consecutive messages.
- Local/cloud execution distinction, FAST mode, pagination, low-spec adaptation.
- All Rust/SQLite/auth/IPC functionality.

## Redesign
- **Type:** Inter Display with tighter tracking for hierarchy, mono for instrumentation only, tabular numerals for metrics. Numbers become structural.
- **Chat:** text-first transcript. User statements are typographic entries with a lime tick, no bubble. Assistant prose is unboxed with generous measure; code is a "technical plate" defined by a single top rule and mono header. Context/model status lives in a slim execution strip, not badges.
- **Local inference identity:** a compact waveform glyph + `LOCAL / CPU` mono signature. Cloud gets a node-link glyph + `REMOTE / PROVIDER`. Distinct, static where possible, cheap to render.
- **Composer:** command-line anatomy — `›` prompt glyph, hairline top rule, control strip divided by rules, no enclosing card.
- **Admin:** console ledger — large tabular figures separated by hairlines instead of KPI cards; plain rule-separated rows; audit as terminal lines.
- **System telemetry:** segmented gauges with tick marks, app memory and model memory as two separate tracks, no boxes.
- **Models/Settings/Projects/Library:** inventory lists and chaptered settings with rules, not card grids.

## Constraints
No new dependencies. No blur. No gradient backgrounds. CSS transforms/opacity only for motion. Preserve low-spec mode and all backend commands.
