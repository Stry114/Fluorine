#!/usr/bin/env python3
"""Generate web/src/charset.js: the default common-character input sequence.

Digits + letters + the most frequent hanzi of the corpus, ordered by descending
frequency (symbols are left to the user's document). By default the corpus is
the user's Obsidian vault: every Markdown note under it (hidden folders and the
AGENTS.md instruction file excluded), counting raw hanzi occurrences. Pass PDF
paths to use the older textbook mode instead, where each book's counts are
normalised by that book's total hanzi count before being summed, so books of
different length contribute equally.

Requires PyMuPDF only for PDF mode (`python3 -m pip install pymupdf`).

Usage:
  python3 scripts/generate-web-charset.py [--top N] [--out PATH] [--notes-dir DIR] [PDF ...]
With no arguments the Obsidian notes are used; if that folder is absent the
default textbooks are used.
"""
import argparse
import collections
import json
import os

DEFAULT_NOTES_DIR = "/Users/strylee/Documents/Obsidian Vault"
DEFAULT_PDFS = [
    "/Users/strylee/Library/Containers/com.tencent.xinWeChat/Data/Documents/"
    "xwechat_files/wxid_lkthlens5agw22_1726/msg/file/2026-12/药理学.pdf",
    "/Users/strylee/Library/Containers/com.tencent.xinWeChat/Data/Documents/"
    "xwechat_files/wxid_lkthlens5agw22_1726/msg/file/2026-11/15. 病理生理学 .pdf",
    "/Users/strylee/Desktop/解剖学-fr/07. 局部解剖学（第10版）.pdf",
]
DEFAULT_OUT = "web/src/charset.js"
DEFAULT_TOP = 1000
# The vault's AGENTS.md is agent instructions, not a study note.
EXCLUDED_NOTE_FILES = {"AGENTS.md"}

DIGITS = "0123456789"
UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
LOWER = "abcdefghijklmnopqrstuvwxyz"
# Common punctuation, inserted one per line in the middle of the first rows
# (so it appears inside the text flow rather than as a separate symbols row).
PUNCTUATION = "，。、；：！？（）《》【】…—“”‘’·～"


def is_hanzi(ch):
    return "\u4e00" <= ch <= "\u9fff"


def note_frequencies(notes_dir, top_n):
    """Count hanzi in every Markdown note under notes_dir (raw occurrences)."""
    if not os.path.isdir(notes_dir):
        raise FileNotFoundError(notes_dir)
    counter = collections.Counter()
    total = 0
    files = 0
    for dirpath, dirnames, filenames in os.walk(notes_dir):
        # Skip hidden folders such as .obsidian / .tmp_*.
        dirnames[:] = sorted(name for name in dirnames if not name.startswith("."))
        for filename in sorted(filenames):
            if not filename.endswith(".md") or filename in EXCLUDED_NOTE_FILES:
                continue
            path = os.path.join(dirpath, filename)
            try:
                with open(path, encoding="utf-8") as fh:
                    text = fh.read()
            except (OSError, UnicodeDecodeError):
                continue
            files += 1
            for ch in text:
                if is_hanzi(ch):
                    counter[ch] += 1
                    total += 1
    ordered = [
        ch
        for ch, _ in sorted(counter.items(), key=lambda item: (-item[1], item[0]))[:top_n]
    ]
    covered = sum(counter[ch] for ch in ordered)
    return ordered, files, len(counter), total, covered


def book_relative_frequencies(pdf_path):
    import pymupdf

    doc = pymupdf.open(pdf_path)
    counter = collections.Counter()
    for page in doc:
        for ch in page.get_text():
            if is_hanzi(ch):
                counter[ch] += 1
    total = sum(counter.values())
    relative = {ch: n / total for ch, n in counter.items()} if total else {}
    return relative, len(counter), total


def combined_frequencies(pdf_paths, top_n):
    combined = collections.Counter()
    stats = []
    for path in pdf_paths:
        relative, distinct, total = book_relative_frequencies(path)
        combined.update(relative)
        stats.append((path, distinct, total))
    ordered = [ch for ch, _ in combined.most_common(top_n)]
    total_score = sum(combined.values())
    covered = sum(combined[ch] for ch in ordered)
    return ordered, stats, len(combined), total_score, covered


def js_string(value):
    return json.dumps(value, ensure_ascii=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdfs", nargs="*", default=None)
    parser.add_argument(
        "--notes-dir",
        default=None,
        help="Obsidian vault folder; default is the user's vault and Markdown notes are scanned.",
    )
    parser.add_argument("--top", type=int, default=DEFAULT_TOP)
    parser.add_argument("--out", default=DEFAULT_OUT)
    args = parser.parse_args()

    use_notes = bool(args.notes_dir) or not args.pdfs
    if use_notes:
        notes_dir = args.notes_dir or DEFAULT_NOTES_DIR
        if not os.path.isdir(notes_dir):
            if args.notes_dir:
                raise SystemExit("notes directory not found: %s" % notes_dir)
            use_notes = False

    if use_notes:
        hanzi, files, distinct, total, covered = note_frequencies(notes_dir, args.top)
        coverage = covered / total if total else 0.0
        corpus = "Obsidian notes"
        if args.top >= distinct:
            picked = "all %d distinct hanzi" % distinct
        else:
            picked = "the top %d hanzi" % args.top
        header = (
            "/*\n"
            " * Default common-character input sequence (used when no document is open).\n"
            " * Digits + letters + %s of the user's %s (%s),\n"
            " * ordered by descending frequency.\n"
            " * Corpus: %d Markdown notes (hidden folders and AGENTS.md excluded),\n"
            " * %d hanzi in total, %d distinct; the selected hanzi cover %.1f%% of all\n"
            " * note hanzi. Ties at the cutoff are broken by Unicode code point.\n"
            " * Regenerate with scripts/generate-web-charset.py.\n"
            " */\n"
            % (picked, corpus, notes_dir, files, total, distinct, coverage * 100)
        )
        summary = (
            "%d note files, %d hanzi total, %d distinct; selected %d hanzi cover %.1f%%"
            % (files, total, distinct, len(hanzi), coverage * 100)
        )
    else:
        pdfs = args.pdfs or DEFAULT_PDFS
        hanzi, stats, distinct, total_score, covered = combined_frequencies(pdfs, args.top)
        coverage = covered / total_score if total_score else 0.0
        names = "、".join(path.rsplit("/", 1)[-1].strip() for path, _, _ in stats)
        detail = "; ".join(
            "%s: %d distinct / %d hanzi" % (path.rsplit("/", 1)[-1].strip(), d, t)
            for path, d, t in stats
        )
        if args.top >= distinct:
            picked = "all %d distinct hanzi" % distinct
        else:
            picked = "the top %d hanzi" % args.top
        header = (
            "/*\n"
            " * Default common-character input sequence (used when no document is open).\n"
            " * Digits + letters + %s of the reference\n"
            " * textbooks (%s), ordered by descending combined frequency.\n"
            " * Each book's counts are divided by that book's total hanzi count before\n"
            " * summing, so differing book lengths do not skew the order (%s).\n"
            " * %d distinct hanzi combined; the selected hanzi cover %.1f%% of the weighted mass.\n"
            " * Regenerate with scripts/generate-web-charset.py.\n"
            " */\n"
            % (picked, names, detail, distinct, coverage * 100)
        )
        summary = ""

    rows = [DIGITS, UPPER, LOWER]
    joined = "".join(hanzi)
    for i in range(0, len(joined), 20):
        rows.append(joined[i : i + 20])
    for idx, mark in enumerate(PUNCTUATION):
        if idx >= len(rows):
            rows[-1] += mark
            continue
        line = rows[idx]
        mid = len(line) // 2
        rows[idx] = line[:mid] + mark + line[mid:]
    sequence = "\n".join(rows)

    # characters = unique visible characters in sequence order (punctuation included).
    seen = set()
    ordered_chars = []
    for ch in sequence:
        if ch.isspace() or ch in seen:
            continue
        seen.add(ch)
        ordered_chars.append(ch)
    characters = "".join(ordered_chars)

    body = (
        "(function (global) {\n"
        "  'use strict';\n"
        "  const Fluorine = global.Fluorine || (global.Fluorine = {});\n"
        "  const hanzi = %s;\n"
        "  const characters = %s;\n"
        "  const sequence = %s;\n"
        "  Fluorine.DefaultCharset = {\n"
        "    digits: %s,\n"
        "    upper: %s,\n"
        "    lower: %s,\n"
        "    hanzi: hanzi,\n"
        "    characters: Array.from(characters),\n"
        "    sequence: sequence,\n"
        "  };\n"
        "})(typeof window !== 'undefined' ? window : globalThis);\n"
    ) % (
        js_string(joined),
        js_string(characters),
        js_string(sequence),
        js_string(DIGITS),
        js_string(UPPER),
        js_string(LOWER),
    )
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(header + body)
    print(
        "wrote %s: %d chars (%d hanzi, coverage %.1f%%)%s"
        % (
            args.out,
            len(characters),
            len(hanzi),
            coverage * 100,
            (" [" + summary + "]") if summary else "",
        )
    )


if __name__ == "__main__":
    main()
