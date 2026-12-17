/*
 * Fluorine web core: shared value types and text planning.
 * Classic script (no modules) so the page also works when opened from file://.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});

  // Minimum advance width (font units, em = 1000): 1/5 of the standard width.
  // Keeps tiny dots / punctuation clickable in the writable preview and avoids
  // zero-width glyphs in exported fonts.
  const MIN_ADVANCE_WIDTH = 200;
  Fluorine.MIN_ADVANCE_WIDTH = MIN_ADVANCE_WIDTH;

  const WritingGuide = {
    // A physically square writing guide in normalized trackpad coordinates.
    square: function (trackpadSize) {
      const height = 0.72;
      const aspect = Math.max(0.2, trackpadSize.width / Math.max(1, trackpadSize.height));
      const width = height / aspect;
      return {
        x: 0.5 - width / 2,
        y: 0.5 - height / 2,
        width: width,
        height: height,
      };
    },
  };

  // Mirrors Foundation's CharacterSet.whitespacesAndNewlines.
  function isWhitespaceOrNewline(codePoint) {
    return (
      (codePoint >= 0x09 && codePoint <= 0x0d) ||
      codePoint === 0x20 ||
      codePoint === 0x85 ||
      codePoint === 0xa0 ||
      codePoint === 0x1680 ||
      (codePoint >= 0x2000 && codePoint <= 0x200a) ||
      codePoint === 0x2028 ||
      codePoint === 0x2029 ||
      codePoint === 0x202f ||
      codePoint === 0x205f ||
      codePoint === 0x3000
    );
  }

  function isSingleScalar(value) {
    return Array.from(value).length === 1;
  }

  function uniqueVisibleCharacters(text) {
    const seen = new Set();
    const result = [];
    for (const character of Array.from(text)) {
      const scalars = Array.from(character);
      if (scalars.length !== 1) continue;
      const codePoint = character.codePointAt(0);
      if (codePoint < 0x20 || codePoint > 0xffff) continue;
      if (isWhitespaceOrNewline(codePoint)) continue;
      if (!seen.has(character)) {
        seen.add(character);
        result.push(character);
      }
    }
    return result;
  }

  const ParagraphPlanner = {
    uniqueVisibleCharacters: uniqueVisibleCharacters,
    missingCharacters: function (text, hasGlyph) {
      return uniqueVisibleCharacters(text).filter(function (character) {
        return !hasGlyph(character);
      });
    },
    rerecordQueue: function (selection) {
      return uniqueVisibleCharacters(selection);
    },
  };

  const GlyphCatalog = {
    defaultCharacters: (function () {
      const result = [];
      for (let c = 0x41; c <= 0x5a; c += 1) result.push(String.fromCharCode(c));
      for (let c = 0x61; c <= 0x7a; c += 1) result.push(String.fromCharCode(c));
      for (let c = 0x30; c <= 0x39; c += 1) result.push(String.fromCharCode(c));
      result.push(
        '.', ',', '!', '?', "'", '"', '-', '+', '=', '&',
        '@', '#', ':', ';', '(', ')', '/', '_'
      );
      return result;
    })(),
  };

  Fluorine.WritingGuide = WritingGuide;
  Fluorine.ParagraphPlanner = ParagraphPlanner;
  Fluorine.GlyphCatalog = GlyphCatalog;
  Fluorine.uniqueVisibleCharacters = uniqueVisibleCharacters;
  Fluorine.isWhitespaceOrNewline = isWhitespaceOrNewline;
  Fluorine.isSingleScalar = isSingleScalar;
})(typeof window !== 'undefined' ? window : globalThis);
