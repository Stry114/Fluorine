/*
 * Browser-side counterpart of Sources/FluorineCore/ImportedFont.swift.
 * Uses the vendored opentype.js (MIT) only to parse an existing TTF/OTF and
 * resolve glyph outlines; the resulting contours are flattened and normalised
 * with the same rules as the native app.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});
  const round = Fluorine.roundHalfAwayFromZero;

  function scalePoint(point, scale) {
    return { x: point.x * scale, y: point.y * scale };
  }

  function midpoint(lhs, rhs) {
    return { x: (lhs.x + rhs.x) / 2, y: (lhs.y + rhs.y) / 2 };
  }

  function distance(lhs, rhs) {
    return Math.hypot(lhs.x - rhs.x, lhs.y - rhs.y);
  }

  function flattenQuadratic(start, control, end, tolerance, depth, output, scale) {
    const chordMid = midpoint(start, end);
    if (depth >= 10 || distance(control, chordMid) <= tolerance) {
      output.push(scalePoint(end, scale));
      return;
    }
    const mid = midpoint(control, end);
    const q0 = midpoint(start, control);
    const split = midpoint(q0, mid);
    flattenQuadratic(start, q0, split, tolerance, depth + 1, output, scale);
    flattenQuadratic(split, mid, end, tolerance, depth + 1, output, scale);
  }

  function flattenCubic(start, control1, control2, end, tolerance, depth, output, scale) {
    const chord = distance(start, end);
    const controlDistance = distance(control1, start) +
      distance(control2, control1) + distance(end, control2);
    if (depth >= 10 || controlDistance - chord <= tolerance) {
      output.push(scalePoint(end, scale));
      return;
    }
    const p01 = midpoint(start, control1);
    const p12 = midpoint(control1, control2);
    const p23 = midpoint(control2, end);
    const p012 = midpoint(p01, p12);
    const p123 = midpoint(p12, p23);
    const split = midpoint(p012, p123);
    flattenCubic(start, p01, p012, split, tolerance, depth + 1, output, scale);
    flattenCubic(split, p123, p23, end, tolerance, depth + 1, output, scale);
  }

  function signedArea(polygon) {
    if (polygon.length < 3) return 0;
    let sum = 0;
    for (let index = 0; index < polygon.length; index += 1) {
      const current = polygon[index];
      const next = polygon[(index + 1) % polygon.length];
      sum += current.x * next.y - next.x * current.y;
    }
    return sum / 2;
  }

  function normalizedContourDirections(contours) {
    if (!contours.length) return contours;
    const areas = contours.map(signedArea);
    let outerIndex = 0;
    for (let index = 1; index < areas.length; index += 1) {
      if (Math.abs(areas[index]) > Math.abs(areas[outerIndex])) outerIndex = index;
    }
    if (areas[outerIndex] > 0) {
      return contours.map(function (contour) {
        return contour.slice().reverse();
      });
    }
    return contours;
  }

  function firstEnglishName(names, key) {
    if (!names || !names[key]) return '';
    const entry = names[key];
    return entry.en || entry['en-US'] || entry.en_US ||
      (Object.values(entry)[0] || '');
  }

  class ImportedFont {
    constructor(font, fileName) {
      if (!font || font.supported === false || !font.glyphs || typeof font.charToGlyphIndex !== 'function') {
        throw new Error('无法读取字体文件。');
      }
      this.font = font;
      this.fileName = fileName || '';
      this.unitsPerEm = Number(font.unitsPerEm) ||
        (font.tables && font.tables.head && Number(font.tables.head.unitsPerEm)) || 1000;
      this.familyName = firstEnglishName(font.names, 'fontFamily') ||
        firstEnglishName(font.names, 'preferredFamily') ||
        (fileName || 'ImportedFont');
      this.postScriptName = firstEnglishName(font.names, 'postScriptName') || this.familyName;
      this._glyphCache = {};
      this._supportedBMPCharacters = null;
    }

    static parse(buffer, fileName) {
      if (!global.opentype || typeof global.opentype.parse !== 'function') {
        throw new Error('字体解析库尚未加载。');
      }
      let font;
      try {
        font = global.opentype.parse(buffer);
      } catch (error) {
        throw new Error('无法读取字体文件：' + (error && error.message ? error.message : error));
      }
      return new ImportedFont(font, fileName);
    }

    glyphIndexFor(character) {
      if (!Fluorine.isSingleScalar(character)) return 0;
      const codePoint = character.codePointAt(0);
      if (codePoint > 0xffff || codePoint === 0xffff) return 0;
      try {
        return this.font.charToGlyphIndex(character) || 0;
      } catch (error) {
        return 0;
      }
    }

    hasGlyph(character) {
      return this.glyphIndexFor(character) > 0;
    }

    glyph(character) {
      if (Object.prototype.hasOwnProperty.call(this._glyphCache, character)) {
        return this._glyphCache[character];
      }
      const glyphIndex = this.glyphIndexFor(character);
      if (!glyphIndex) {
        this._glyphCache[character] = null;
        return null;
      }
      let glyph;
      try {
        glyph = this.font.glyphs.get(glyphIndex);
      } catch (error) {
        this._glyphCache[character] = null;
        return null;
      }
      if (!glyph) {
        this._glyphCache[character] = null;
        return null;
      }

      const scale = 1000 / Math.max(1, this.unitsPerEm);
      const tolerance = 0.7 / Math.max(0.0001, scale);
      let path = glyph.path;
      if (typeof path === 'function') {
        try {
          path = path();
        } catch (error) {
          path = null;
        }
      }
      const commands = path && path.commands ? path.commands : [];
      const contours = [];
      let current = [];
      let currentPoint = { x: 0, y: 0 };

      for (const command of commands) {
        if (command.type === 'M') {
          if (current.length >= 3) contours.push(current);
          currentPoint = { x: command.x, y: command.y };
          current = [scalePoint(currentPoint, scale)];
        } else if (command.type === 'L') {
          currentPoint = { x: command.x, y: command.y };
          current.push(scalePoint(currentPoint, scale));
        } else if (command.type === 'Q') {
          const control = { x: command.x1, y: command.y1 };
          const end = { x: command.x, y: command.y };
          flattenQuadratic(currentPoint, control, end, tolerance, 0, current, scale);
          currentPoint = end;
        } else if (command.type === 'C') {
          const control1 = { x: command.x1, y: command.y1 };
          const control2 = { x: command.x2, y: command.y2 };
          const end = { x: command.x, y: command.y };
          flattenCubic(currentPoint, control1, control2, end, tolerance, 0, current, scale);
          currentPoint = end;
        } else if (command.type === 'Z') {
          if (current.length >= 3) {
            contours.push(current);
            current = [];
          }
        }
      }
      if (current.length >= 3) contours.push(current);

      const normalized = normalizedContourDirections(contours);
      const advanceWidth = Math.max(
        Fluorine.MIN_ADVANCE_WIDTH || 200,
        Math.min(1000, round((Number(glyph.advanceWidth) || 0) * scale))
      );
      const result = {
        character: character,
        contours: normalized,
        advanceWidth: advanceWidth,
      };
      this._glyphCache[character] = result;
      return result;
    }

    supportedBMPCharacters() {
      if (this._supportedBMPCharacters) return this._supportedBMPCharacters;
      const result = [];
      const font = this.font;
      const map = font.tables && font.tables.cmap && font.tables.cmap.glyphIndexMap;
      if (map) {
        const keys = Object.keys(map)
          .map(function (key) { return Number(key); })
          .filter(function (value) {
            return Number.isInteger(value) && value >= 0x20 && value <= 0xfffe;
          })
          .sort(function (a, b) { return a - b; });
        for (const codePoint of keys) {
          if ((map[codePoint] || map[String(codePoint)]) > 0 &&
              !Fluorine.isWhitespaceOrNewline(codePoint)) {
            result.push(String.fromCodePoint(codePoint));
          }
        }
      } else {
        for (let codePoint = 0x20; codePoint <= 0xfffe; codePoint += 1) {
          if (Fluorine.isWhitespaceOrNewline(codePoint)) continue;
          const character = String.fromCodePoint(codePoint);
          if (this.glyphIndexFor(character) > 0) result.push(character);
        }
      }
      this._supportedBMPCharacters = result;
      return result;
    }
  }

  Fluorine.ImportedFont = ImportedFont;
})(typeof window !== 'undefined' ? window : globalThis);
