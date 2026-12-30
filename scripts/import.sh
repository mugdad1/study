#!/usr/bin/env bash
# scripts/import.sh — raw dump of PPTX/PDF into a chapter file
#
# Usage:
#   scripts/import.sh pptx <source-file> <card-id>
#   scripts/import.sh pdf  <source-file> <card-id>
#
# Example:
#   scripts/import.sh pptx /path/to/lec-03.pptx os-ch3
#   scripts/import.sh pdf  /path/to/lec-04.pdf sec-l4
#
# The subject is the card id's prefix (os-ch3 -> os), so it is derived rather
# than passed twice, and it is checked against SUBJECTS in js/config.js.
#
# Output:
#   subjects/<subject>/theory/<card-id>.md      (raw tool output, banner comment on line 1)
#   diagrams/<subject>/ch<n>/slide-NNN.*  (PPTX) or page-NNN.png (PDF)
#
# Does NOT:
#   - register the chapter in js/config.js
#   - generate <details class="quick-ref"> or Q&A
#   - modify glossary.json
# You do all of that by hand after the dump.

set -euo pipefail

usage() {
  cat >&2 <<'EOF'
Usage: scripts/import.sh <pptx|pdf> <source-file> <card-id>

  pptx|pdf      Input format
  source-file   Path to .ppt/.pptx or .pdf (read-only source, will be copied)
  card-id       Card id, e.g. pr-ch1 — it becomes the filename
EOF
  exit 1
}

[[ $# -eq 3 ]] || usage

FMT="$1"
SRC="$2"
CARD_ID="$3"

case "$FMT" in
  pptx|pdf) ;;
  *) echo "Error: format must be 'pptx' or 'pdf' (got '$FMT')" >&2; exit 1 ;;
esac

[[ -f "$SRC" ]] || { echo "Error: source not found: $SRC" >&2; exit 1; }

# Resolve project root as the parent of the directory holding this script
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJ_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

# Subject = the card id's prefix before the first "-", validated against the
# subjects that actually exist in config — js/config.js is the single source,
# so a new subject needs no edit here.
SUBJECT="${CARD_ID%%-*}"
if ! SUBJECTS_LIST="$(cd "$PROJ_ROOT" && node -e "import('./js/config.js').then(c => console.log(c.SUBJECTS.map(s => s.id).join(' ')))" 2>/dev/null)"; then
  echo "Error: could not read SUBJECTS from js/config.js (node is required)" >&2
  exit 1
fi
case " $SUBJECTS_LIST " in
  *" $SUBJECT "*) ;;
  *) echo "Error: '${CARD_ID}' starts with '${SUBJECT}', which is not a subject. Pick one of: $SUBJECTS_LIST" >&2; exit 1 ;;
esac

MD_REL="subjects/${SUBJECT}/theory/${CARD_ID}.md"
MD_ABS="$PROJ_ROOT/$MD_REL"

if [[ -f "$MD_ABS" ]]; then
  echo "Warning: $MD_REL already exists — will be overwritten" >&2
fi

# Sanitize: copy source to scratch, never touch the read-only original
SCRATCH="$(mktemp -d /tmp/scratch/import.XXXXXX)"
trap 'rm -rf "$SCRATCH"' EXIT
cp "$SRC" "$SCRATCH/source.bin"

cd "$SCRATCH"
mkdir -p img

LINES_OUT=0
IMG_COUNT=0

if [[ "$FMT" == "pptx" ]]; then
  # Normalize to .pptx for pptx2md
  cp source.bin source.pptx

  # If the original was .ppt, convert via soffice first
  if [[ "$SRC" == *.ppt ]] && ! command -v soffice >/dev/null 2>&1; then
    echo "Error: .ppt input needs soffice to convert" >&2
    exit 1
  fi
  if [[ "$SRC" == *.ppt ]]; then
    soffice --headless --convert-to pptx source.pptx --outdir "$SCRATCH" >/dev/null 2>&1 || true
  fi

  if ! pptx2md source.pptx -o raw.md -i img >/dev/null 2>&1; then
    echo "Error: pptx2md failed on $SRC" >&2
    exit 1
  fi
else
  cp source.bin source.pdf
  pdftotext -layout source.pdf raw.md || { echo "Error: pdftotext failed" >&2; exit 1; }
  pdfimages -png source.pdf img/page 2>/dev/null || echo "Warning: pdfimages found no embedded images" >&2
fi

[[ -f raw.md ]] || { echo "Error: no markdown produced" >&2; exit 1; }
LINES_OUT=$(wc -l < raw.md)

mkdir -p "$(dirname "$MD_ABS")"
IMG_COUNT=0

# Build final markdown with banner + H1 title
SRC_BASE="$(basename "$SRC")"
{
  echo "<!-- RAW DUMP from $SRC_BASE on $(date -I) — hand-edit: merge slides into ## steps, add quick-ref, add Q&A -->"
  echo "# $SRC_BASE"
  echo
  cat raw.md
} > "$MD_ABS"

cat <<EOF

Done.
  Wrote $MD_REL ($LINES_OUT lines)

Next steps (do by hand):
  1. Cut the dump down to ONE exam topic — a card, not a lecture.
  2. Write it as a lesson: prose, diagrams, then the chapter exam at the end.
  3. Put the questions BEFORE the material, and verify every number.
  4. Register the card in js/config.js (CHAPTERS.<subject>) with its course,
     marks and paper.
  # NOTE: no CACHE bump needed — sw.js is network-first for /subjects/.
EOF
