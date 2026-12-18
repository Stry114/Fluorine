#!/usr/bin/env python3
"""Align the hanzi of a handwritten TTF and give them consistent spacing.

Alignment rule (defaults):
  * no scaling: every hanzi keeps the size the writer gave it (characters with
    many strokes naturally read larger and must not be shrunk into a uniform
    box; sparse characters must not be enlarged either);
  * the ink bounding box centre is moved horizontally into the middle of its
    cell and vertically to the median source centre (the set keeps its natural
    baseline position);
  * each hanzi cell is trimmed to its ink width plus a fixed side bearing on
    both sides (default 40 units each = 80-unit gap). Narrow characters no
    longer sit in an oversized 1 em cell, while every glyph keeps equal
    white space on its left and right and stays centred in its own cell.
    Wide characters automatically get a wider cell so neighbours never overlap.

Optional gentle shrinking: pass --min-scale 0.90 (with the default --box 0.90)
to shrink glyphs that exceed the 90% box, but never by more than 10% and never
above 100%. This keeps stroke-weight differences mostly intact.

Non-hanzi glyphs (Latin, digits, punctuation) are left untouched.

Requires fontTools (`python3 -m pip install fonttools`).

Usage:
  python3 scripts/align-font.py IN.ttf OUT.ttf
  python3 scripts/align-font.py IN.ttf OUT.ttf --min-scale 0.90 \
      --family "Fluorine Hand Aligned" --cjk-family "氟手写对齐"
"""
import argparse
import math
import statistics
import sys

from fontTools.ttLib import TTFont


def is_hanzi(codepoint):
    return (
        0x4E00 <= codepoint <= 0x9FFF
        or 0x3400 <= codepoint <= 0x4DBF
        or 0xF900 <= codepoint <= 0xFAFF
    )


def align_font(
    input_path,
    output_path,
    box_fraction=0.90,
    min_scale=1.0,
    side_bearing=40,
    center_y=None,
    family=None,
    cjk_family=None,
    postscript_name=None,
    version=None,
):
    font = TTFont(input_path)
    upem = font["head"].unitsPerEm
    glyf = font["glyf"]
    hmtx = font["hmtx"]
    cmap = font.getBestCmap() or {}
    glyph_order = font.getGlyphOrder()
    hanzi = [(cp, glyph_name) for cp, glyph_name in cmap.items() if is_hanzi(cp)]
    if not hanzi:
        raise SystemExit("no CJK unified hanzi found in cmap")

    for _, glyph_name in hanzi:
        if glyf[glyph_name].isComposite():
            raise SystemExit(
                "composite glyph %s is unsupported; this script expects simple glyphs"
                % glyph_name
            )

    target = upem * box_fraction
    if center_y is None:
        centers = []
        for _, glyph_name in hanzi:
            glyph = glyf[glyph_name]
            if glyph.numberOfContours != 0:
                centers.append((glyph.yMin + glyph.yMax) / 2)
        center_y = round(statistics.median(centers))

    scaled_count = 0
    for _, glyph_name in hanzi:
        glyph = glyf[glyph_name]
        if glyph.numberOfContours == 0:
            continue
        width = glyph.xMax - glyph.xMin
        height = glyph.yMax - glyph.yMin
        if width <= 0 or height <= 0:
            continue
        if min_scale < 1.0:
            scale = max(min_scale, min(1.0, target / max(width, height)))
        else:
            scale = 1.0
        if scale < 1.0:
            scaled_count += 1
        source_cx = (glyph.xMin + glyph.xMax) / 2
        source_cy = (glyph.yMin + glyph.yMax) / 2
        new_width = width * scale
        advance = math.ceil(new_width) + 2 * side_bearing
        target_center_x = advance / 2
        coordinates = glyph.coordinates
        for index, (x, y) in enumerate(coordinates):
            coordinates[index] = (
                round((x - source_cx) * scale + target_center_x),
                round((y - source_cy) * scale + center_y),
            )
        glyph.recalcBounds(glyf)
        hmtx[glyph_name] = (advance, glyph.xMin)

    nonempty = [name for name in glyph_order if glyf[name].numberOfContours != 0]
    head = font["head"]
    head.xMin = min(glyf[name].xMin for name in nonempty)
    head.yMin = min(glyf[name].yMin for name in nonempty)
    head.xMax = max(glyf[name].xMax for name in nonempty)
    head.yMax = max(glyf[name].yMax for name in nonempty)
    hhea = font["hhea"]
    hhea.advanceWidthMax = max(hmtx[name][0] for name in glyph_order)
    hhea.minLeftSideBearing = min(hmtx[name][1] for name in glyph_order)
    hhea.minRightSideBearing = min(
        hmtx[name][0] - glyf[name].xMax for name in nonempty
    )
    hhea.xMaxExtent = max(glyf[name].xMax for name in nonempty)
    font["OS/2"].xAvgCharWidth = round(
        sum(hmtx[name][0] for name in glyph_order) / len(glyph_order)
    )

    if family or cjk_family:
        new_family = family or "Fluorine Hand Aligned"
        new_cjk = cjk_family or new_family
        new_postscript = postscript_name or "".join(
            ch for ch in new_family if ch.isalnum() or ch in "-_"
        )
        name_table = font["name"]
        subfamilies = {}
        for record in name_table.names:
            if record.platformID == 3 and record.platEncID == 1 and record.nameID == 2:
                subfamilies[(record.langID)] = record.toUnicode()
        for record in name_table.names:
            if record.platformID != 3 or record.platEncID != 1:
                continue
            if record.nameID in (1, 16):
                record.string = (new_cjk if record.langID == 0x0804 else new_family).encode(
                    "utf-16-be"
                )
            elif record.nameID in (4, 18):
                family_value = new_cjk if record.langID == 0x0804 else new_family
                subfamily = subfamilies.get(record.langID, "Regular")
                record.string = (family_value + " " + subfamily).encode("utf-16-be")
            elif record.nameID == 6:
                record.string = new_postscript.encode("utf-16-be")
            elif record.nameID == 3:
                record.string = (new_postscript + "-" + (version or "1.000")).encode(
                    "utf-16-be"
                )
            elif record.nameID == 5 and version:
                record.string = ("Version " + version).encode("utf-16-be")

    if version:
        font["head"].fontRevision = float(version)

    font.save(output_path)
    print(
        "aligned %d hanzi: min-scale %.2f (scaled %d), min advance %d, centre y=%d -> %s"
        % (
            len(hanzi),
            min_scale,
            scaled_count,
            upem,
            center_y,
            output_path,
        )
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--box", type=float, default=0.90, help="shrink target: longest ink side / em (default 0.90; only used with --min-scale < 1)")
    parser.add_argument("--min-scale", type=float, default=1.0, help="smallest allowed scale; 1.0 = no scaling (default)")
    parser.add_argument("--side-bearing", type=int, default=40, help="white space kept on each side of a hanzi (default 40 units)")
    parser.add_argument("--center-y", type=int, default=None, help="vertical ink centre (default: source median)")
    parser.add_argument("--family", default=None, help="rename the Latin family")
    parser.add_argument("--cjk-family", default=None, help="rename the zh-CN family")
    parser.add_argument("--postscript-name", default=None, help="PostScript name, e.g. Fluorine-Hand")
    parser.add_argument("--version", default=None, help="font version, e.g. 1.100")
    args = parser.parse_args()
    align_font(
        args.input,
        args.output,
        box_fraction=args.box,
        min_scale=args.min_scale,
        side_bearing=args.side_bearing,
        center_y=args.center_y,
        family=args.family,
        cjk_family=args.cjk_family,
        postscript_name=args.postscript_name,
        version=args.version,
    )


if __name__ == "__main__":
    sys.exit(main())
