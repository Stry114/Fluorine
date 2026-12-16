/*
 * Port of Sources/FluorineCore/TrueTypeFontBuilder.swift.
 * Produces a real TrueType (glyf/loca) font entirely in the browser.
 * Byte layout mirrors the Swift writer so exports stay interchangeable.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});
  const normalizer = Fluorine.GlyphMetricsNormalizer;
  const StrokeGeometry = Fluorine.StrokeGeometry;
  const round = Fluorine.roundHalfAwayFromZero;

  class ByteWriter {
    constructor() {
      this.bytes = [];
    }
    u8(value) {
      this.bytes.push(value & 0xff);
    }
    u16(value) {
      const v = clampU16(value);
      this.u8(v >>> 8);
      this.u8(v);
    }
    i16(value) {
      const v = clampI16(value);
      this.u16(v < 0 ? v + 0x10000 : v);
    }
    u32(value) {
      const v = value >>> 0;
      this.u8(v >>> 24);
      this.u8(v >>> 16);
      this.u8(v >>> 8);
      this.u8(v);
    }
    i64(value) {
      let n = BigInt(value);
      if (n < 0n) n += 1n << 64n;
      for (let shift = 56n; shift >= 0n; shift -= 8n) {
        this.u8(Number((n >> shift) & 0xffn));
      }
    }
    raw(bytes) {
      for (let index = 0; index < bytes.length; index += 1) {
        this.bytes.push(bytes[index]);
      }
    }
    utf16be(text) {
      for (let index = 0; index < text.length; index += 1) {
        this.u16(text.charCodeAt(index));
      }
    }
    toBytes() {
      return Uint8Array.from(this.bytes);
    }
  }

  function clampU16(value) {
    if (!Number.isFinite(value)) return 0;
    if (value < 0) return 0;
    if (value > 65535) return 65535;
    return Math.trunc(value);
  }

  function clampU16Wrap(value) {
    return value & 0xffff;
  }

  function clampI16(value) {
    if (!Number.isFinite(value)) return 0;
    const v = Math.trunc(value);
    if (v < -32768) return -32768;
    if (v > 32767) return 32767;
    return v;
  }

  function paddedLength(length) {
    return (length + 3) & ~3;
  }

  function tableChecksum(input) {
    const padded = paddedLength(input.length);
    let sum = 0;
    for (let index = 0; index < padded; index += 4) {
      const word =
        ((input[index] || 0) << 24) |
        ((input[index + 1] || 0) << 16) |
        ((input[index + 2] || 0) << 8) |
        (input[index + 3] || 0);
      sum = (sum + (word >>> 0)) >>> 0;
    }
    return sum >>> 0;
  }

  function integerBounds(contours) {
    const points = [];
    for (const contour of contours) {
      for (const point of contour) points.push(point);
    }
    if (!points.length) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    }
    let minX = points[0].x;
    let maxX = points[0].x;
    let minY = points[0].y;
    let maxY = points[0].y;
    for (let index = 1; index < points.length; index += 1) {
      const point = points[index];
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY };
  }

  function boundsIsEmpty(bounds) {
    return (
      bounds.minX === 0 && bounds.minY === 0 && bounds.maxX === 0 && bounds.maxY === 0
    );
  }

  function buildNotDefGlyph() {
    const outer = [
      { x: 80, y: 0 },
      { x: 80, y: 900 },
      { x: 920, y: 900 },
      { x: 920, y: 0 },
    ];
    const inner = [
      { x: 150, y: 70 },
      { x: 850, y: 70 },
      { x: 850, y: 830 },
      { x: 150, y: 830 },
    ];
    const contours = [outer, inner];
    return {
      codepoint: null,
      contours: contours,
      advanceWidth: 1000,
      data: null,
      bounds: integerBounds(contours),
    };
  }

  function buildSpaceGlyph() {
    return {
      codepoint: 0x20,
      contours: [],
      advanceWidth: 240,
      data: null,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    };
  }

  function buildGlyph(record, codepoint, normalized) {
    const resolved =
      normalized ||
      normalizer.normalize(record.character, record.strokes, record.trackpadSize);
    const integerContours = (resolved ? resolved.contours : [])
      .map(function (contour) {
        return contour.map(function (point) {
          return {
            x: clampI16(round(point.x)),
            y: clampI16(round(point.y)),
          };
        });
      })
      .filter(function (contour) {
        return contour.length >= 3;
      });

    return {
      codepoint: codepoint,
      contours: integerContours,
      advanceWidth: resolved ? resolved.advanceWidth : 600,
      data: null,
      bounds: integerBounds(integerContours),
    };
  }

  function buildImportedGlyph(imported, codepoint) {
    const integerContours = (imported.contours || [])
      .map(function (contour) {
        return contour.map(function (point) {
          return {
            x: clampI16(round(point.x)),
            y: clampI16(round(point.y)),
          };
        });
      })
      .filter(function (contour) {
        return contour.length >= 3;
      });
    return {
      codepoint: codepoint,
      contours: integerContours,
      advanceWidth: Math.max(0, Math.min(1000, imported.advanceWidth)),
      data: null,
      bounds: integerBounds(integerContours),
    };
  }

  function encodeSimpleGlyph(contours, bounds) {
    if (!contours.length) return new Uint8Array(0);
    const writer = new ByteWriter();
    writer.i16(contours.length);
    writer.i16(bounds.minX);
    writer.i16(bounds.minY);
    writer.i16(bounds.maxX);
    writer.i16(bounds.maxY);

    let endPoint = -1;
    for (const contour of contours) {
      endPoint += contour.length;
      writer.u16(endPoint);
    }
    writer.u16(0); // No TrueType instructions.

    const points = [];
    for (const contour of contours) {
      for (const point of contour) points.push(point);
    }
    for (let index = 0; index < points.length; index += 1) {
      writer.u8(0x01); // On-curve, full signed 16-bit coordinate deltas.
    }

    let previousX = 0;
    for (const point of points) {
      writer.i16(point.x - previousX);
      previousX = point.x;
    }
    let previousY = 0;
    for (const point of points) {
      writer.i16(point.y - previousY);
      previousY = point.y;
    }
    return writer.toBytes();
  }

  function buildGlyphTable(glyphs) {
    const result = glyphs.map(function (glyph) {
      return Object.assign({}, glyph, {
        data: encodeSimpleGlyph(glyph.contours, glyph.bounds),
      });
    });

    const offsets = [];
    const glyfBytes = [];
    for (const glyph of result) {
      offsets.push(glyfBytes.length);
      for (const byte of glyph.data) glyfBytes.push(byte);
      if (glyfBytes.length % 2 !== 0) glyfBytes.push(0);
    }
    offsets.push(glyfBytes.length);

    const longLoca = (offsets[offsets.length - 1] || 0) > 0x1fffe;
    const locaWriter = new ByteWriter();
    if (longLoca) {
      for (const offset of offsets) locaWriter.u32(offset);
    } else {
      for (const offset of offsets) locaWriter.u16(offset / 2);
    }

    return {
      glyphs: result,
      glyfData: Uint8Array.from(glyfBytes),
      locaData: locaWriter.toBytes(),
      longLoca: longLoca,
    };
  }

  function makeHeadTable(timestamp, bounds, longLoca) {
    const writer = new ByteWriter();
    writer.u32(0x00010000);
    writer.u32(0x00010000);
    writer.u32(0); // checkSumAdjustment, patched later.
    writer.u32(0x5f0f3cf5);
    writer.u16(0x000b);
    writer.u16(1000);
    writer.i64(timestamp);
    writer.i64(timestamp);
    writer.i16(bounds.minX);
    writer.i16(bounds.minY);
    writer.i16(bounds.maxX);
    writer.i16(bounds.maxY);
    writer.u16(0);
    writer.u16(8);
    writer.i16(2);
    writer.i16(longLoca ? 1 : 0);
    writer.i16(0);
    return writer.toBytes();
  }

  function makeHheaTable(
    advanceWidthMax,
    minLeftSideBearing,
    minRightSideBearing,
    xMaxExtent,
    numberOfHMetrics
  ) {
    const writer = new ByteWriter();
    writer.u32(0x00010000);
    writer.i16(StrokeGeometry.fontAscender);
    writer.i16(StrokeGeometry.fontDescender);
    writer.i16(0);
    writer.u16(advanceWidthMax);
    writer.i16(minLeftSideBearing);
    writer.i16(minRightSideBearing);
    writer.i16(xMaxExtent);
    writer.i16(1);
    for (let index = 0; index < 7; index += 1) writer.i16(0);
    writer.u16(numberOfHMetrics);
    return writer.toBytes();
  }

  function makeMaxpTable(glyphCount, maxPoints, maxContours) {
    const writer = new ByteWriter();
    writer.u32(0x00010000);
    writer.u16(glyphCount);
    writer.u16(maxPoints);
    writer.u16(maxContours);
    writer.u16(0);
    writer.u16(0);
    writer.u16(1);
    for (let index = 0; index < 8; index += 1) writer.u16(0);
    return writer.toBytes();
  }

  function makeOS2Table(averageAdvance, firstChar, lastChar, hasCJK) {
    const writer = new ByteWriter();
    writer.u16(4);
    writer.i16(averageAdvance);
    writer.u16(400);
    writer.u16(5);
    writer.u16(0);

    // Subscript, superscript, and strikeout metrics.
    for (let index = 0; index < 8; index += 1) writer.i16(0);
    writer.i16(50);
    writer.i16(300);
    writer.i16(0);
    writer.raw([2, 0, 5, 3, 0, 0, 0, 0, 0, 0]); // PANOSE

    // Unicode ranges (OpenType OS/2 bit positions): Basic Latin(0),
    // Latin-1 Supplement(1), General Punctuation(31); CJK Symbols and
    // Punctuation(48) + CJK Unified Ideographs(59) in range2; Halfwidth and
    // Fullwidth Forms(68) in range3.
    writer.u32(0x80000003); // Basic Latin + Latin-1 Supplement + General Punctuation.
    writer.u32(hasCJK ? 0x08010000 : 0); // CJK Symbols/Punctuation + CJK Unified Ideographs.
    writer.u32(hasCJK ? 0x00000010 : 0); // Halfwidth and Fullwidth Forms.
    writer.u32(0);
    writer.raw(Array.from('FLOR').map(function (c) { return c.charCodeAt(0); }));
    writer.u16(0x0040);
    writer.u16(firstChar);
    writer.u16(lastChar);
    writer.i16(StrokeGeometry.fontAscender);
    writer.i16(StrokeGeometry.fontDescender);
    writer.i16(0);
    writer.u16(1000);
    writer.u16(250);
    // Code page ranges: Latin 1 (bit 0); Simplified Chinese 936 (bit 18) and
    // Traditional Chinese 950 (bit 20) so Word treats the font as CJK-capable.
    writer.u32(hasCJK ? 0x00140001 : 0x00000001);
    writer.u32(0);
    writer.i16(500);
    writer.i16(700);
    writer.u16(0);
    writer.u16(32);
    writer.u16(0);
    return writer.toBytes();
  }

  function makeHmtxTable(glyphs, leftSideBearings) {
    const writer = new ByteWriter();
    for (let index = 0; index < glyphs.length; index += 1) {
      writer.u16(glyphs[index].advanceWidth);
      writer.i16(leftSideBearings[index]);
    }
    return writer.toBytes();
  }

  function makeCmapTable(glyphs) {
    const mappings = [];
    glyphs.forEach(function (glyph, index) {
      if (glyph.codepoint !== null) {
        mappings.push({ codepoint: glyph.codepoint, glyphID: index });
      }
    });
    mappings.sort(function (a, b) {
      return a.codepoint - b.codepoint;
    });

    const segments = mappings.concat([{ codepoint: 0xffff, glyphID: 0 }]);
    const segmentCount = segments.length;
    const segCountX2 = segmentCount * 2;
    const entrySelector = Math.floor(Math.log2(Math.max(1, segmentCount)));
    const searchRange = 2 * (1 << entrySelector);
    const rangeShift = segCountX2 - searchRange;

    const subtable = new ByteWriter();
    const length = 16 + 8 * segmentCount;
    subtable.u16(4);
    subtable.u16(length);
    subtable.u16(0);
    subtable.u16(segCountX2);
    subtable.u16(searchRange);
    subtable.u16(entrySelector);
    subtable.u16(rangeShift);

    for (const segment of segments) subtable.u16(segment.codepoint);
    subtable.u16(0);
    for (const segment of segments) subtable.u16(segment.codepoint);
    for (const segment of segments) {
      subtable.u16(clampU16Wrap(segment.glyphID - segment.codepoint));
    }
    for (let index = 0; index < segments.length; index += 1) subtable.u16(0);

    const cmap = new ByteWriter();
    cmap.u16(0);
    cmap.u16(2);
    const subtableOffset = 4 + 8 * 2;
    cmap.u16(0);
    cmap.u16(3);
    cmap.u32(subtableOffset);
    cmap.u16(3);
    cmap.u16(1);
    cmap.u32(subtableOffset);
    cmap.raw(subtable.toBytes());
    return cmap.toBytes();
  }

  function makeNameTable(familyName, postScriptName) {
    const records = [
      [1, familyName],
      [2, 'Regular'],
      [3, postScriptName + '-1.000'],
      [4, familyName + ' Regular'],
      [5, 'Version 1.000'],
      [6, postScriptName],
    ];
    const encoded = records.map(function (entry) {
      const writer = new ByteWriter();
      writer.utf16be(entry[1]);
      return { nameID: entry[0], bytes: writer.toBytes() };
    });

    const stringOffset = 6 + 12 * encoded.length;
    const writer = new ByteWriter();
    writer.u16(0);
    writer.u16(encoded.length);
    writer.u16(stringOffset);

    let stringOffsetValue = 0;
    for (const entry of encoded) {
      writer.u16(3);
      writer.u16(1);
      writer.u16(0x0409);
      writer.u16(entry.nameID);
      writer.u16(entry.bytes.length);
      writer.u16(stringOffsetValue);
      stringOffsetValue += entry.bytes.length;
    }
    for (const entry of encoded) {
      writer.raw(entry.bytes);
    }
    return writer.toBytes();
  }

  function makePostTable() {
    const writer = new ByteWriter();
    writer.u32(0x00030000);
    writer.u32(0);
    writer.i16(-100);
    writer.i16(50);
    writer.u32(0);
    writer.u32(0);
    writer.u32(0);
    writer.u32(0);
    writer.u32(0);
    return writer.toBytes();
  }

  function assembleFont(initialTables) {
    const tables = initialTables.slice();
    const numTables = tables.length;
    const entrySelector = Math.floor(Math.log2(numTables));
    const searchRange = 16 * (1 << entrySelector);
    const rangeShift = numTables * 16 - searchRange;

    let offset = 12 + 16 * numTables;
    for (const table of tables) {
      table.offset = offset;
      table.checksum = tableChecksum(table.data);
      offset += paddedLength(table.data.length);
      if (offset >= 0x7fffffff) {
        throw new Error('字形轮廓过大，无法写入 TrueType 字体。');
      }
    }

    const writer = new ByteWriter();
    writer.u32(0x00010000);
    writer.u16(numTables);
    writer.u16(searchRange);
    writer.u16(entrySelector);
    writer.u16(rangeShift);

    for (const table of tables) {
      for (let index = 0; index < table.tag.length; index += 1) {
        writer.u8(table.tag.charCodeAt(index));
      }
      writer.u32(table.checksum);
      writer.u32(table.offset);
      writer.u32(table.data.length);
    }

    let headOffset = null;
    for (const table of tables) {
      if (table.tag === 'head') headOffset = table.offset;
      writer.raw(table.data);
      const padding = paddedLength(table.data.length) - table.data.length;
      for (let index = 0; index < padding; index += 1) writer.u8(0);
    }

    if (headOffset === null) {
      throw new Error('字形轮廓过大，无法写入 TrueType 字体。');
    }

    const fontBytes = writer.toBytes();
    const adjustment = (0xb1b0afba - tableChecksum(fontBytes)) >>> 0;
    const view = new DataView(fontBytes.buffer);
    view.setUint32(headOffset + 8, adjustment, false);
    return fontBytes;
  }

  function globalBounds(glyphs) {
    const nonEmpty = glyphs.filter(function (glyph) {
      return !boundsIsEmpty(glyph.bounds);
    });
    if (!nonEmpty.length) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
    }
    const result = {
      minX: nonEmpty[0].bounds.minX,
      minY: nonEmpty[0].bounds.minY,
      maxX: nonEmpty[0].bounds.maxX,
      maxY: nonEmpty[0].bounds.maxY,
    };
    for (let index = 1; index < nonEmpty.length; index += 1) {
      const bounds = nonEmpty[index].bounds;
      result.minX = Math.min(result.minX, bounds.minX);
      result.minY = Math.min(result.minY, bounds.minY);
      result.maxX = Math.max(result.maxX, bounds.maxX);
      result.maxY = Math.max(result.maxY, bounds.maxY);
    }
    return result;
  }

  function averageAdvanceWidth(glyphs) {
    if (!glyphs.length) return 0;
    let total = 0;
    for (const glyph of glyphs) total += glyph.advanceWidth;
    return clampI16(Math.trunc(total / glyphs.length));
  }

  function isCJK(codepoint) {
    return (
      (codepoint >= 0x3400 && codepoint <= 0x4dbf) ||
      (codepoint >= 0x4e00 && codepoint <= 0x9fff) ||
      (codepoint >= 0xf900 && codepoint <= 0xfaff)
    );
  }

  function sanitizedFamilyName(input) {
    const trimmed = (input || '').trim();
    return trimmed.length ? trimmed : 'Fluorine Hand';
  }

  function sanitizedPostScriptName(input) {
    let name = '';
    for (const character of Array.from(input)) {
      if (character === '-' || /[\p{L}\p{N}]/u.test(character)) {
        name += character;
      } else {
        name += '-';
      }
    }
    while (name.includes('--')) name = name.replace(/--/g, '-');
    name = name.replace(/^-+|-+$/g, '');
    if (!name.length) name = 'FluorineHand';
    return Array.from(name).slice(0, 63).join('');
  }

  function sortedByCodePoint(entries) {
    return entries.slice().sort(function (a, b) {
      const aValue = a.character.codePointAt(0);
      const bValue = b.character.codePointAt(0);
      return (aValue === undefined ? 0xffffffff : aValue) -
        (bValue === undefined ? 0xffffffff : bValue);
    });
  }

  function makeFontData(options) {
    const document = options.document;
    const importedGlyphs = options.importedGlyphs || {};
    const normalizedGlyphs = options.normalizedGlyphs || {};
    const now = options.now instanceof Date ? options.now : new Date();
    const familyName = options.familyName;

    const records = sortedByCodePoint(
      Object.keys(document.glyphs || {}).map(function (key) {
        const record = document.glyphs[key];
        if (!record) return null;
        // The map key is the authoritative character; a stale record.character
        // must never move/drop a recorded glyph in the exported font.
        return Object.assign({}, record, { character: key });
      }).filter(function (record) {
        return record && record.strokes && record.strokes.length > 0;
      })
    );

    let glyphs = [buildNotDefGlyph()];
    const recordedCharacters = new Set();

    for (const record of records) {
      if (!Fluorine.isSingleScalar(record.character)) continue;
      const scalar = record.character.codePointAt(0);
      if (scalar > 0xffff || scalar === 0xffff) continue;
      recordedCharacters.add(record.character);
      glyphs.push(buildGlyph(record, scalar, normalizedGlyphs[record.character]));
    }

    const importedRecords = sortedByCodePoint(
      Object.keys(importedGlyphs).map(function (character) {
        return { character: character, glyph: importedGlyphs[character] };
      })
    );
    for (const entry of importedRecords) {
      if (recordedCharacters.has(entry.character)) continue;
      if (!Fluorine.isSingleScalar(entry.character)) continue;
      const scalar = entry.character.codePointAt(0);
      if (scalar > 0xffff || scalar === 0xffff) continue;
      glyphs.push(buildImportedGlyph(entry.glyph, scalar));
    }

    if (!glyphs.some(function (glyph) { return glyph.codepoint === 0x20; })) {
      glyphs.push(buildSpaceGlyph());
    }

    if (glyphs.length <= 2) {
      throw new Error('还没有可以导出的字符。至少写完一个字再导出。');
    }

    const notDef = glyphs[0];
    const rest = glyphs.slice(1).sort(function (a, b) {
      const aValue = a.codepoint === null ? 0xffffffff : a.codepoint;
      const bValue = b.codepoint === null ? 0xffffffff : b.codepoint;
      return aValue - bValue;
    });
    glyphs = [notDef].concat(rest);

    const resolvedFamily = sanitizedFamilyName(familyName);
    const postScriptName = sanitizedPostScriptName(resolvedFamily);
    const timestamp = Math.trunc(now.getTime() / 1000) + 2082844800;

    const build = buildGlyphTable(glyphs);
    glyphs = build.glyphs;

    const bounds = globalBounds(glyphs);
    let maxPoints = 0;
    let maxContours = 0;
    let maxAdvance = 0;
    for (const glyph of glyphs) {
      const points = glyph.contours.reduce(function (total, contour) {
        return total + contour.length;
      }, 0);
      maxPoints = Math.max(maxPoints, points);
      maxContours = Math.max(maxContours, glyph.contours.length);
      maxAdvance = Math.max(maxAdvance, glyph.advanceWidth);
    }

    const leftSideBearings = glyphs.map(function (glyph) {
      return boundsIsEmpty(glyph.bounds) ? 0 : glyph.bounds.minX;
    });
    const rightSideBearings = glyphs.map(function (glyph) {
      if (boundsIsEmpty(glyph.bounds)) return clampI16(glyph.advanceWidth);
      return clampI16(glyph.advanceWidth - glyph.bounds.maxX);
    });
    const xMaxExtents = glyphs.map(function (glyph) {
      return boundsIsEmpty(glyph.bounds) ? 0 : clampI16(glyph.bounds.maxX);
    });

    const numberOfHMetrics = glyphs.length;
    const codePoints = glyphs
      .filter(function (glyph) { return glyph.codepoint !== null; })
      .map(function (glyph) { return glyph.codepoint; });
    const firstChar = clampU16(
      codePoints.length ? Math.min.apply(null, codePoints) : 0
    );
    const lastChar = clampU16(
      codePoints.length ? Math.max.apply(null, codePoints) : 0
    );
    const averageAdvance = averageAdvanceWidth(glyphs);
    const hasCJK = codePoints.some(isCJK);
    const maxLeft = leftSideBearings.reduce(function (a, b) { return Math.min(a, b); }, 32767);
    const maxRight = rightSideBearings.reduce(function (a, b) { return Math.min(a, b); }, 32767);
    const maxExtent = xMaxExtents.reduce(function (a, b) { return Math.max(a, b); }, -32768);

    const tables = [
      { tag: 'OS/2', data: makeOS2Table(averageAdvance, firstChar, lastChar, hasCJK) },
      { tag: 'cmap', data: makeCmapTable(glyphs) },
      { tag: 'glyf', data: build.glyfData },
      { tag: 'head', data: makeHeadTable(timestamp, bounds, build.longLoca) },
      {
        tag: 'hhea',
        data: makeHheaTable(
          maxAdvance,
          maxLeft,
          maxRight,
          maxExtent,
          numberOfHMetrics
        ),
      },
      { tag: 'hmtx', data: makeHmtxTable(glyphs, leftSideBearings) },
      { tag: 'loca', data: build.locaData },
      { tag: 'maxp', data: makeMaxpTable(glyphs.length, maxPoints, maxContours) },
      { tag: 'name', data: makeNameTable(resolvedFamily, postScriptName) },
      { tag: 'post', data: makePostTable() },
    ];
    tables.sort(function (a, b) {
      if (a.tag < b.tag) return -1;
      if (a.tag > b.tag) return 1;
      return 0;
    });

    const fontData = assembleFont(tables);
    return {
      data: fontData,
      familyName: resolvedFamily,
      postScriptName: postScriptName,
      glyphCount: glyphs.length,
      characters: glyphs.filter(function (glyph) {
        return glyph.codepoint !== null;
      }).map(function (glyph) {
        return String.fromCodePoint(glyph.codepoint);
      }),
    };
  }

  Fluorine.TrueTypeFontBuilder = {
    makeFontData: makeFontData,
    tableChecksum: tableChecksum,
    paddedLength: paddedLength,
  };
})(typeof window !== 'undefined' ? window : globalThis);
