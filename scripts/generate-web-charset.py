#!/usr/bin/env python3
"""Generate web/src/charset.js: the default common-character input sequence.

Digits + letters + the most frequent hanzi of the reference textbooks, ordered
by descending combined frequency (symbols are left to the user's document).
Each book's counts are
normalised by that book's total hanzi count (relative frequency) before being
summed, so books of different total length contribute equally and a longer book
does not dominate the ordering.

Requires PyMuPDF (`python3 -m pip install pymupdf`).

Usage:
  python3 scripts/generate-web-charset.py [--top N] [--out PATH] [PDF ...]
With no PDF arguments the two default textbooks are used.
"""
import argparse
import collections
import json

DEFAULT_PDFS = [
    "/Users/strylee/Library/Containers/com.tencent.xinWeChat/Data/Documents/"
    "xwechat_files/wxid_lkthlens5agw22_1726/msg/file/2026-12/药理学.pdf",
    "/Users/strylee/Library/Containers/com.tencent.xinWeChat/Data/Documents/"
    "xwechat_files/wxid_lkthlens5agw22_1726/msg/file/2026-11/15. 病理生理学 .pdf",
    "/Users/strylee/Desktop/解剖学-fr/07. 局部解剖学（第10版）.pdf",
]
DEFAULT_OUT = "web/src/charset.js"
DEFAULT_TOP = 1000

DIGITS = "0123456789"
UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
LOWER = "abcdefghijklmnopqrstuvwxyz"
# Common punctuation, inserted one per line in the middle of the first rows
# (so it appears inside the text flow rather than as a separate symbols row).
PUNCTUATION = "，。、；：！？（）《》【】…—“”‘’·～"


def book_relative_frequencies(pdf_path):
    import pymupdf

    doc = pymupdf.open(pdf_path)
    counter = collections.Counter()
    for page in doc:
        for ch in page.get_text():
            if "一" <= ch <= "鿿":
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
    parser.add_argument("pdfs", nargs="*", default=DEFAULT_PDFS)
    parser.add_argument("--top", type=int, default=DEFAULT_TOP)
    parser.add_argument("--out", default=DEFAULT_OUT)
    args = parser.parse_args()
    pdfs = args.pdfs or DEFAULT_PDFS

    hanzi, stats, distinct, total_score, covered = combined_frequencies(pdfs, args.top)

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

    coverage = covered / total_score if total_score else 0.0
    names = "、".join(path.rsplit("/", 1)[-1].strip() for path, _, _ in stats)
    detail = "; ".join(
        "%s: %d distinct / %d hanzi" % (path.rsplit("/", 1)[-1].strip(), d, t)
        for path, d, t in stats
    )
    header = (
        "/*\n"
        " * Default common-character input sequence (used when no document is open).\n"
        " * Digits + letters + the top %d hanzi of the reference\n"
        " * textbooks (%s), ordered by descending combined frequency.\n"
        " * Each book's counts are divided by that book's total hanzi count before\n"
        " * summing, so differing book lengths do not skew the order (%s).\n"
        " * %d distinct hanzi combined; top %d cover %.1f%% of the weighted mass.\n"
        " * Regenerate with scripts/generate-web-charset.py.\n"
        " */\n" % (args.top, names, detail, distinct, args.top, coverage * 100)
    )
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
        "wrote %s: %d chars (%d hanzi, weighted coverage %.1f%%)"
        % (args.out, len(characters), len(hanzi), coverage * 100)
    )


if __name__ == "__main__":
    main()
