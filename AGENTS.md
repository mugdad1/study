# AGENTS.md

Entry point for anyone — human or AI agent — working on **study**.

**What it is:** an offline-first study PWA. Cards are plain markdown files; the
browser parses them into steps with questions, grades the answers on the page,
and keeps progress in `localStorage`. There is no build step, no bundler, no
package manager and no CDN. The whole app is static files served from the repo
root.

---

## Run it

```bash
python3 scripts/serve.py 8081        # or: node scripts/serve.mjs 8081
./study                              # starts the server and opens the browser
```

`scripts/serve.py` and `scripts/serve.mjs` serve with `Cache-Control: no-store`,
so a normal reload always picks up edits. Open `http://127.0.0.1:8081/`.

On Windows: `study.cmd` (cmd) or `.\study.ps1` (PowerShell) — both need `node`
on `PATH`.

---

## Layout

| Path | What lives there |
|---|---|
| `index.html`, `css/style.css` | the single page and its styles |
| `sw.js` | service worker — precaches `SHELL`, serves `/subjects/` network-first |
| `manifest.json`, `icons/`, `offline.html` | PWA install + offline fallback |
| `js/app.js` | boot, routing (`?subject=`, `?chapter=`), quiz flow |
| `js/config.js` | `SUBJECTS`, `CHAPTERS`, `DAYS`, `EXAMS` — the single source of truth |
| `js/parser.js` | markdown card → `{ steps: [{ title, content, questions }] }` |
| `js/renderer.js` | renders a card, inline question answering, quiz review |
| `js/state.js` | progress and mastery in `localStorage` |
| `js/data.js`, `js/search.js`, `js/sidebar.js` | card loading, search index, tab/dropdown |
| `js/sim.js`, `js/labs.js`, `js/widgets*.js`, `js/widget-dom.js` | interactive widgets embedded in cards |
| `js/sounds.js`, `js/pomodoro.js`, `js/theme.js` | ambience, the 30-minute timer, theme |
| `subjects/<subject>/theory/<card-id>.md` | the cards themselves |
| `subjects/<subject>/lab/` | optional lab cards (same format) |
| `scripts/` | `serve.*`, `check.sh`, `check-win.mjs`, `import.sh` |
| `tools/` | reading-time/weight estimates |
| `test/` | `node --test` suites |
| `vendor/` | vendored KaTeX and highlight.js (no network needed) |

**Current state:** the corpus is empty. `SUBJECTS = []`, `CHAPTERS = {}`, no
cards under `subjects/`. The shell still loads and the gate still passes. Filling
it back in is: write a card file, add one object to `CHAPTERS` in
`js/config.js` (plus a `SUBJECTS` entry if the tab is new).

---

## Card format

A card is one markdown file: `# Title`, then any number of `## Section`
headings. Each section is one step on the page.

```markdown
# OS 5 — Process Synchronization

## Two cashiers, one notebook

Prose goes here. One idea per paragraph, one physical line per paragraph.

**Q:** What is the protected region called?
- the critical section (correct)
- the remainder section
- the ready queue
- the page frame
**Answer:** the critical section — the code that changes shared data.

## Next section
```

Rules that the parser and the gate rely on:

- **Questions** start with `**Q:**`, options are `- ...` lines, the right one
  carries `(correct)`, and the explanation is `**Answer:** ...`.
- **Concept steps** must have at least one Q&A each (check 4/6).
- **No hard wrapping** inside a paragraph, list item or answer line — one
  physical line per block. The parser closes a bold span at the first line break,
  so wrapped text prints `**` literally or cuts the answer.
- **Widgets** are placeholders the renderer replaces:
  `<div class="widget" data-widget="race"></div>`. Registered names live in
  `js/widgets.js` / `js/widgets-sec.js` / `js/widgets-web.js`, with pure logic
  in `js/labs.js`.
- **Images** are relative paths, e.g. `![alt](diagrams/<subject>/<card-id>/<file>.svg)`.
- **No meta header**: no `**Source:**`, no objectives list, no reading-time
  estimate. Title, blank line, straight into the teaching.
- **Teaching voice:** open each section with a concrete scene and real numbers
  before naming the idea; define a term only after the thing it names has
  happened; keep bullets for steps or conditions that must be counted, not for
  vocabulary dumps.

---

## Adding a card

1. Write `subjects/<subject>/theory/<card-id>.md` (id is the filename stem).
2. Add an object to `CHAPTERS[<subject>]` in `js/config.js` — at minimum
   `id`, `num`, `name`, `title`, `label`, `type`, `pass`; see the schema comment
   at the top of the `CHAPTERS` block.
3. If it is a new subject, add `{ id, label }` to `SUBJECTS` and an empty
   `CHAPTERS[<id>]` array.
4. Put any diagrams under `diagrams/<subject>/<card-id>/` and reference them.
5. If you add a file that should work offline, list it in `SHELL` in `sw.js`.
   (Cards under `/subjects/` do not need listing — the service worker serves
   them network-first.)

`scripts/import.sh` is a helper for turning a PPTX/PDF deck into a raw card dump.

---

## Keep it green

```bash
./scripts/check.sh          # Linux/macOS — the gate, six checks
node scripts/check-win.mjs  # Windows twin of the same gate
```

`check.sh` runs:

1. unit tests (`node --test test/*.test.js`)
2. no CDN or absolute URLs in `js/`, `index.html`, `sw.js`, `css/style.css`
3. `config.js` ↔ `subjects/` files in sync, both directions
4. every chapter parses and every concept step has Q&A
5. every `SHELL` entry in `sw.js` exists
6. no personal content in coursework

Run it before every commit. Tests live in `test/` and use only `node:test` —
no npm packages.

---

## House rules

- English only in the app and its code.
- Offline-first: no network dependency for the app itself, no CDN links.
  The optional sound picker needs `data/streams.json` (not bundled); without it
  the picker simply stays empty.
- `study` is app-only: no `docs/` tree. `AGENTS.md` and `README.md` are the only
  two prose files at the root.
- Everything is plain JS (ES modules in the browser, `node --test` in CI-less
  checks). No new dependencies.
- Accessibility and small screens matter: every widget works with keyboard and
  touch, and the layout holds at phone widths.
- `git` commits should have a neutral author; the repo is public and MIT
  licensed (see `LICENSE`).
