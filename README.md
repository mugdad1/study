# study

An offline-first study app that runs from a folder.

Cards are plain markdown files. Open the app and it parses each card into steps,
asks the questions inline, marks your answer, and keeps your progress in the
browser. There is no build step, no package manager, no framework and no CDN —
just static HTML, CSS and JavaScript you can serve from disk.

**Tip:** this app is especially useful if you have access to LLMs — an AI agent
can write and iterate on the markdown cards (see [`AGENTS.md`](AGENTS.md)) far
faster than typing them by hand.

## Run it

```bash
python3 scripts/serve.py 8081        # or: node scripts/serve.mjs 8081
```

Then open <http://127.0.0.1:8081/>.

`./study` starts the server and opens the browser in one step. On Windows use
`study.cmd` (cmd) or `.\study.ps1` (PowerShell) — both need `node` on `PATH`.

## Features

- **Cards** — one markdown file per topic, split into sections, each with prose
  and multiple-choice questions.
- **Inline answering** — pick an option, get the answer and the explanation in
  place, then move on.
- **Progress** — per-card mastery is saved in the browser (`localStorage`); no
  account, no server.
- **Interactive widgets** — small simulations (a race-condition stepper, a
  scheduler Gantt chart, page replacement, and more) embedded directly in cards.
- **Search, tabs, dark theme, PWA** — installable, works offline after first
  load, installs nothing on the host.
- **Pomodoro timer** — an optional 30-minute strip.

Tracks and diagrams are not bundled; the repo ships the app shell and its tests.

More cards are added by dropping markdown files under `subjects/` and listing
them in `js/config.js`. See [`AGENTS.md`](AGENTS.md) for the card format and how
to add one.

## Repository layout

```
index.html        the single page
css/style.css     all styles
js/               app, parser, renderer, state, labs and widgets
subjects/         cards: subjects/<subject>/theory/<card-id>.md
scripts/          local server, gate, import helper
test/             node --test suites
vendor/           vendored KaTeX + highlight.js
sw.js             service worker (offline shell)
```

## Checks

```bash
./scripts/check.sh          # Linux / macOS
node scripts/check-win.mjs  # Windows
```

Six checks: unit tests, no CDN/absolute URLs, config ↔ card files in sync,
cards parse with Q&A, service-worker shell entries exist, no personal content in
coursework.

## License

MIT — see [`LICENSE`](LICENSE).
