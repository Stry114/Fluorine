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

    const minAdvance = (global.Fluorine && global.Fluorine.MIN_ADVANCE_WIDTH) || 200;
    return {
      codepoint: codepoint,
      contours: integerContours,
      advanceWidth: Math.max(minAdvance, resolved ? resolved.advanceWidth : 600),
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
      advanceWidth: Math.max(
        (global.Fluorine && global.Fluorine.MIN_ADVANCE_WIDTH) || 200,
        Math.min(1000, imported.advanceWidth)
      ),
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

  function makeOS2Table(averageAdvance, firstChar, lastChar, ranges) {
    const unicodeRange1 = ranges.unicodeRange1 >>> 0;
    const unicodeRange2 = ranges.unicodeRange2 >>> 0;
    const unicodeRange3 = ranges.unicodeRange3 >>> 0;
    const unicodeRange4 = ranges.unicodeRange4 >>> 0;
    const codePage1 = ranges.codePage1 >>> 0;
    const codePage2 = ranges.codePage2 >>> 0;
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

    writer.u32(unicodeRange1);
    writer.u32(unicodeRange2);
    writer.u32(unicodeRange3);
    writer.u32(unicodeRange4);
    writer.raw(Array.from('FLOR').map(function (c) { return c.charCodeAt(0); }));
    writer.u16(0x0040);
    writer.u16(firstChar);
    writer.u16(lastChar);
    writer.i16(StrokeGeometry.fontAscender);
    writer.i16(StrokeGeometry.fontDescender);
    writer.i16(0);
    writer.u16(1000);
    writer.u16(250);
    writer.u32(codePage1);
    writer.u32(codePage2);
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

  // Name records for Word: the en-US (0x0409) records carry the Latin family
  // name and the zh-CN (0x0804) records carry a Chinese family name. Windows and
  // Word only classify a font as a CJK (Chinese) font - and only offer it in the
  // East Asian font list - when the name table contains the 2052 language
  // records (as SimHei / 楷体 / 等线 do). A CJK family additionally expects the
  // style names (ID 2/4) to mention the script ("雅黑"), so we mirror that.
  function makeNameTable(latinFamily, postScriptName, options) {
    const opts = options || {};
    const cjk = opts.cjk === true;
    const subfamily = opts.subfamily || 'Regular';
    const version = typeof opts.version === 'string' && opts.version.trim()
      ? opts.version.trim()
      : '1.000';
    const designer = typeof opts.designer === 'string' ? opts.designer.trim() : '';
    const copyright = typeof opts.copyright === 'string' ? opts.copyright.trim() : '';
    // The zh-CN family name follows the Microsoft CJK convention ("微软雅黑",
    // "等线"): "<Latin family> 手写" so Word shows a distinct Chinese entry.
    const cjkFamily = cjk ? (opts.cjkFamily || (latinFamily + ' 手写')) : '';

    const entries = [
      [0x0409, 1, latinFamily],
      [0x0409, 3, postScriptName + '-' + version],
      [0x0409, 4, latinFamily + ' ' + subfamily],
      [0x0409, 5, 'Version ' + version],
      [0x0409, 6, postScriptName],
      [0x0409, 2, subfamily],
    ];
    if (copyright) entries.push([0x0409, 0, copyright]);
    if (designer) entries.push([0x0409, 9, designer]);
    if (cjk) {
      entries.push(
        [0x0804, 1, cjkFamily],
        [0x0804, 2, subfamily],
        [0x0804, 4, cjkFamily + ' ' + subfamily],
      );
    }
    entries.sort(function (a, b) {
      return a[0] - b[0] || a[1] - b[1];
    });

    const encoded = entries.map(function (entry) {
      const writer = new ByteWriter();
      writer.utf16be(entry[2]);
      return { platform: 3, encoding: 1, language: entry[0], nameID: entry[1], bytes: writer.toBytes() };
    });

    const stringOffset = 6 + 12 * encoded.length;
    const writer = new ByteWriter();
    writer.u16(0);
    writer.u16(encoded.length);
    writer.u16(stringOffset);

    let stringOffsetValue = 0;
    for (const entry of encoded) {
      writer.u16(entry.platform);
      writer.u16(entry.encoding);
      writer.u16(entry.language);
      writer.u16(entry.nameID);
      writer.u16(entry.bytes.length);
      writer.u16(stringOffsetValue);
      stringOffsetValue += entry.bytes.length;
    }
    for (const entry of encoded) writer.raw(entry.bytes);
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

  // OS/2 ulUnicodeRange bits, in OpenType bit order: bit n belongs to word
  // floor(n/32) at offset (31 - n%32).
  const UNICODE_RANGE_BITS = [
    [0, 0x0000, 0x007f], // Basic Latin
    [1, 0x0080, 0x00ff], // Latin-1 Supplement
    [2, 0x0100, 0x017f], // Latin Extended-A
    [3, 0x0180, 0x024f], // Latin Extended-B
    [7, 0x0370, 0x03ff], // Greek and Coptic
    [9, 0x0400, 0x04ff], // Cyrillic
    [31, 0x2000, 0x206f], // General Punctuation
    [32, 0x2070, 0x209f], // Superscripts And Subscripts
    [33, 0x20a0, 0x20cf], // Currency Symbols
    [35, 0x2100, 0x214f], // Letterlike Symbols
    [37, 0x2190, 0x21ff], // Arrows
    [38, 0x2200, 0x22ff], // Mathematical Operators
    [42, 0x2460, 0x24ff], // Enclosed Alphanumerics
    [45, 0x25a0, 0x25ff], // Geometric Shapes
    [46, 0x2600, 0x26ff], // Miscellaneous Symbols
    [48, 0x3000, 0x303f], // CJK Symbols And Punctuation
    [49, 0x3040, 0x309f], // Hiragana
    [50, 0x30a0, 0x30ff], // Katakana
    [52, 0x3130, 0x318f], // Hangul Compatibility Jamo
    [54, 0x3200, 0x32ff], // Enclosed CJK Letters And Months
    [55, 0x3300, 0x33ff], // CJK Compatibility
    [56, 0xac00, 0xd7af], // Hangul Syllables
    [59, 0x4e00, 0x9fff], // CJK Unified Ideographs
    [59, 0x3400, 0x4dbf], // CJK Unified Ideographs Extension A
    [61, 0xf900, 0xfaff], // CJK Compatibility Ideographs
    [65, 0xfe10, 0xfe1f], // Vertical Forms
    [65, 0xfe30, 0xfe4f], // CJK Compatibility Forms
    [68, 0xff00, 0xffef], // Halfwidth And Fullwidth Forms
  ];

  // Code page bits: Latin 1 (0), Cyrillic 1251 (2), Greek 1253 (3),
  // Simplified Chinese GBK/GB2312 936 (18), Big5 950 (20), Japanese 932 (17),
  // Korean Wansung 949 (19).
  function computeOS2Ranges(codePoints) {
    const words = [0, 0, 0, 0];
    let hasCJK = false;
    let hasHanzi = false;
    let hasHangul = false;
    for (const cp of codePoints) {
      for (const [bit, start, end] of UNICODE_RANGE_BITS) {
        if (cp >= start && cp <= end) {
          // >>> 0 keeps the sign bit (e.g. CJK bit 59) an unsigned high bit.
          words[Math.floor(bit / 32)] = (words[Math.floor(bit / 32)] | (1 << (31 - (bit % 32)))) >>> 0;
        }
      }
      if (isCJK(cp)) hasCJK = true;
      if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) ||
          (cp >= 0xf900 && cp <= 0xfaff)) hasHanzi = true;
      if (cp >= 0xac00 && cp <= 0xd7af) hasHangul = true;
    }
    const codePage1 = hasHanzi
      ? 0x00140001 // Latin 1 + GB2312/GBK 936 + Big5 950
      : (hasHangul ? 0x000c0001 : 0x00000001);
    return {
      unicodeRange1: words[0] >>> 0,
      unicodeRange2: words[1] >>> 0,
      unicodeRange3: words[2] >>> 0,
      unicodeRange4: words[3] >>> 0,
      codePage1: codePage1 >>> 0,
      codePage2: 0,
      hasCJK: hasCJK || hasHanzi,
      hasHanzi: hasHanzi,
    };
  }

  /* ---- 'meta' table: dlng/slng script declarations ----

  Windows (and Word) consult OS/2 ulUnicodeRange/ulCodePageRange first, but
  fonts that are meant for a specific script also publish the OpenType 'meta'
  table's dlng (designed languages) and slng (supported languages) tags. */
  // opentype.js (and the OpenType spec) expect a 16-byte header:
  // version, flags, dataMaps offset, data-map count; each map is
  // tag/offset/length with offsets relative to the table start, and each
  // payload is UTF-8 text (space/comma separated language tags).
  function makeMetaTable(dlng, slng) {
    const entries = [['dlng', dlng]];
    if (slng) entries.push(['slng', slng]);
    const payloads = entries.map(function (entry) {
      const bytes = [];
      for (const ch of entry[1]) {
        const code = ch.codePointAt(0);
        if (code < 0x80) bytes.push(code);
        else bytes.push(code & 0xff); // language tags are ASCII by design
      }
      return { tag: entry[0], data: bytes };
    });
    const dataMapsOffset = 16;
    const payloadStart = dataMapsOffset + 12 * payloads.length;
    let offset = payloadStart;
    const writer = new ByteWriter();
    writer.u32(1); // version
    writer.u32(0); // flags
    writer.u32(dataMapsOffset);
    writer.u32(payloads.length);
    for (const payload of payloads) {
      writer.raw(Array.from(payload.tag).map(function (ch) { return ch.charCodeAt(0); }));
      writer.u32(offset);
      writer.u32(payload.data.length);
      offset += payload.data.length;
    }
    for (const payload of payloads) writer.raw(payload.data);
    return writer.toBytes();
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
    const ranges = computeOS2Ranges(codePoints);
    const hasCJK = ranges.hasCJK;
    const maxLeft = leftSideBearings.reduce(function (a, b) { return Math.min(a, b); }, 32767);
    const maxRight = rightSideBearings.reduce(function (a, b) { return Math.min(a, b); }, 32767);
    const maxExtent = xMaxExtents.reduce(function (a, b) { return Math.max(a, b); }, -32768);

    const tables = [
      { tag: 'OS/2', data: makeOS2Table(averageAdvance, firstChar, lastChar, ranges) },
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
      {
        tag: 'name',
        data: makeNameTable(resolvedFamily, postScriptName, {
          cjk: ranges.hasHanzi,
          subfamily: options.subfamily,
          cjkFamily: options.cjkFamily,
          version: options.version,
          designer: options.designer,
          copyright: options.copyright,
        }),
      },
      { tag: 'post', data: makePostTable() },
    ];
    // Script declarations: dlng/slng tell Windows/WPS/Word the font is designed
    // for Simplified Chinese (the same declaration Microsoft YaHei uses).
    if (ranges.hasHanzi) {
      tables.push({
        tag: 'meta',
        data: makeMetaTable('zh-Hans', 'Hans, Hant, Latn'),
      });
    }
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
