#!/usr/bin/env python3
"""Normalise the hanzi of a handwritten TTF and give them consistent spacing.

Alignment rule (defaults):
  * every CJK unified/extension/compatibility glyph is uniformly scaled (aspect
    ratio preserved) so that its ink bounding box's longest side is 90% of the
    em square (900 units in a 1000-unit font);
  * the ink bounding box centre is moved to x = em/2 and to the median source
    vertical centre (so the whole set keeps its natural baseline position);
  * every hanzi gets an advance width of exactly 1 em (1000), so characters
    sit in uniform full-width cells; the glyph centre is also the cell centre.

Non-hanzi glyphs (Latin, digits, punctuation) are left untouched.

Requires fontTools (`python3 -m pip install fonttools`).

Usage:
  python3 scripts/align-font.py IN.ttf OUT.ttf
  python3 scripts/align-font.py IN.ttf OUT.ttf --box 0.90 \
      --family "Fluorine Hand Aligned" --cjk-family "氟手写对齐"
"""
import argparse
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
    center_y=None,
    family=None,
    cjk_family=None,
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
    target_advance = upem
    target_center_x = upem / 2
    if center_y is None:
        centers = []
        for _, glyph_name in hanzi:
            glyph = glyf[glyph_name]
            if glyph.numberOfContours != 0:
                centers.append((glyph.yMin + glyph.yMax) / 2)
        center_y = round(statistics.median(centers))

    for _, glyph_name in hanzi:
        glyph = glyf[glyph_name]
        if glyph.numberOfContours == 0:
            continue
        width = glyph.xMax - glyph.xMin
        height = glyph.yMax - glyph.yMin
        if width <= 0 or height <= 0:
            continue
        scale = target / max(width, height)
        source_cx = (glyph.xMin + glyph.xMax) / 2
        source_cy = (glyph.yMin + glyph.yMax) / 2
        coordinates = glyph.coordinates
        for index, (x, y) in enumerate(coordinates):
            coordinates[index] = (
                round((x - source_cx) * scale + target_center_x),
                round((y - source_cy) * scale + center_y),
            )
        glyph.recalcBounds(glyf)
        hmtx[glyph_name] = (target_advance, glyph.xMin)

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
        new_postscript = "".join(ch for ch in new_family if ch.isalnum() or ch in "-_")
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
                record.string = (new_postscript + "-1.000").encode("utf-16-be")

    font.save(output_path)
    print(
        "aligned %d hanzi: box %.0f/%.0f (%.0f%%), advance %d, centre x=%.0f y=%d -> %s"
        % (
            len(hanzi),
            target,
            upem,
            box_fraction * 100,
            target_advance,
            target_center_x,
            center_y,
            output_path,
        )
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--box", type=float, default=0.90, help="longest ink side / em (default 0.90)")
    parser.add_argument("--center-y", type=int, default=None, help="vertical ink centre (default: source median)")
    parser.add_argument("--family", default=None, help="rename the Latin family")
    parser.add_argument("--cjk-family", default=None, help="rename the zh-CN family")
    args = parser.parse_args()
    align_font(
        args.input,
        args.output,
        box_fraction=args.box,
        center_y=args.center_y,
        family=args.family,
        cjk_family=args.cjk_family,
    )


if __name__ == "__main__":
    sys.exit(main())
