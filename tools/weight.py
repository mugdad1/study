#!/usr/bin/env python3
"""Measure how heavy each chapter actually is, in minutes of real work.

Three things cost time, and a Q&A count only sees one of them:
  reading  words / 200          first pass over the prose
  recall   Q&A x 1.5            answer it out loud, mark what you missed
  typing   code lines x 0.4     retype the script/markup, fix the typos

Then a difficulty multiplier: a short chapter that resists you costs more
than a long one you skim. These are judgements, not measurements -- change
them in DIFF and re-run; the schedule is the thing that has to fit you.
"""
import re, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DIFF = {
    ("pr", "ch1"): 1.5, ("pr", "ch2"): 1.6, ("pr", "ch3"): 1.3,
    ("sec", "ch0"): 1.0, ("sec", "ch1"): 1.1, ("sec", "ch2"): 1.1,
    ("sec", "ch3"): 1.2, ("sec", "ch4"): 1.4, ("sec", "ch5"): 1.5,
    ("sec", "ch6"): 1.4, ("sec", "review"): 0.9,
    ("os", "ch0"): 1.0, ("os", "ch1"): 1.1, ("os", "ch2"): 1.3,
    ("os", "ch3"): 1.4, ("os", "ch4"): 1.3, ("os", "ch5"): 1.7,
    ("os", "exam1"): 1.0,
    ("web", "ch0"): 0.9, ("web", "ch1"): 0.9, ("web", "html-structure"): 0.9,
    ("web", "html-tags"): 0.85, ("web", "html-tables"): 0.9,
    ("web", "html-forms"): 1.0, ("web", "css-introduction"): 1.1,
    ("os", "lab4"): 1.0, ("os", "lab5"): 1.0, ("os", "lab6"): 1.1,
    ("os", "lab7"): 1.1, ("os", "lab8"): 1.2,
    ("os", "quiz1"): 0.9, ("sec", "quiz2"): 0.9,
}

ORDER = {
    "pr": ["ch1", "ch2", "ch3"],
    "sec": ["ch0", "ch1", "ch2", "ch3", "ch4", "ch5", "ch6", "review"],
    "web": ["ch0", "ch1", "html-structure", "html-tags", "html-tables",
            "html-forms", "css-introduction"],
    "os": ["ch0", "ch1", "ch2", "ch3", "ch4", "ch5", "exam1",
           "lab4", "lab5", "lab6", "lab7", "lab8"],
}

CH5_SLICES = {"ch5": [("ch5a", 0, 10), ("ch5b", 10, 18),
                      ("ch5c", 18, 26), ("ch5d", 26, 31)]}


def path(subj, ch):
    for d in ("theory", "lab"):
        p = f"{ROOT}/subjects/{subj}/{d}/{ch}.md"
        if os.path.exists(p):
            return p
    return None


# Only these languages are lines that actually get typed. Everything else in a
# fenced block is `text` — sample output that is only read — and counting it as
# typing inflated the total from 1275 lines to 4002 and made every chapter look
# heavy.
TYPED = {"bash", "sh", "shell", "html", "css", "js", "javascript", "c", "cpp",
         "python", "d", "json", "xml", "php", "sql", "diff", "makefile",
         "yaml", "ini"}


def measure(text):
    qa = len(re.findall(r"^\*\*Q:\*\*", text, re.M))
    words = len(text.split())
    code = on = 0
    lang = None
    for l in text.splitlines():
        if l.startswith("```"):
            if not on:
                lang = l[3:].strip().lower()
                on = True
            else:
                on = False
                lang = None
            continue
        if on and l.strip() and lang in TYPED:
            code += 1
    return qa, words, code


def measure_ch5_slice(lo, hi):
    """ch5 is sliced by step, so measure only the steps inside the range.

    Step boundaries are parser.js's, not a `## Step N:` regex: every `## `
    starts a step, which is why `## Exam Practice` and `## Chapter Summary` are
    steps 30 and 31 and land inside `ch5d [26,31)`. Counting only the numbered
    headings hid those 9 Q&A and made ch5d look lighter than it is.
    """
    text = open(path("os", "ch5"), encoding="utf-8").read()
    qa = words = code = 0
    idx = -1
    in_range = in_code = False
    lang = None
    for l in text.splitlines():
        if l.startswith("# ") or l.startswith("### "):
            continue
        if l.startswith("## "):
            idx += 1
            in_range = lo <= idx < hi
            in_code = False
            lang = None
            continue
        if l.startswith("```") and in_range:
            in_code = not in_code
            lang = (l[3:].strip().lower() if in_code else None)
            continue
        if in_range:
            words += len(l.split())
            qa += len(re.findall(r"^\*\*Q:\*\*", l))
            if in_code and l.strip() and lang in TYPED:
                code += 1
    return qa, words, code


def main():
    rows = []
    for subj, chs in ORDER.items():
        for ch in chs:
            # only OS ch5 is step-sliced; sec/ch5 is a different chapter that
            # happens to share the id, so slicing it by OS's step ranges would
            # measure a slice of the wrong file
            if subj == "os" and ch in CH5_SLICES:
                for name, lo, hi in CH5_SLICES[ch]:
                    qa, w, c = measure_ch5_slice(lo, hi)
                    rows.append((subj, name, qa, w, c, DIFF[(subj, "ch5")]))
                continue
            p = path(subj, ch)
            qa, w, c = measure(open(p, encoding="utf-8").read())
            rows.append((subj, ch, qa, w, c, DIFF[(subj, ch)]))

    print(f"{'unit':18}{'subj':5}{'QA':>5}{'words':>7}{'code':>6}"
          f"{'diff':>6}{'MINUTES':>9}   breakdown")
    tot_min = 0
    weighted = []
    for subj, ch, qa, w, c, d in rows:
        read, rec, typ = w / 200, qa * 1.5, c * 0.4
        minutes = d * (read + rec + typ)
        tot_min += minutes
        weighted.append((subj, ch, qa, w, c, d, minutes, read, rec, typ))
    weighted.sort(key=lambda r: -r[6])
    for subj, ch, qa, w, c, d, m, read, rec, typ in weighted:
        print(f"{ch:18}{subj:5}{qa:5}{w:7}{c:6}{d:6.1f}{m:9.0f}   "
              f"read {read:.0f} + recall {rec:.0f} + type {typ:.0f}")
    print(f"\nTOTAL {tot_min:.0f} minutes = {tot_min/60:.1f} hours "
          f"across 13 study days -> {tot_min/13:.0f} min/day")


if __name__ == "__main__":
    main()
