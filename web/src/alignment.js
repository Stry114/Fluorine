/*
 * In-browser port of scripts/align-font.py's alignment rule.
 *
 * The default alignment keeps every glyph's written size:
 *   - a hanzi keeps its current scale;
 *   - its ink is centred horizontally in a cell of
 *     ceil(ink width) + 2 * side-bearing units;
 *   - its ink centre is moved vertically to the median centre of the set;
 *   - non-hanzi glyphs are left untouched.
 * The web app's legacy advance is "ink right edge". The optional `trailing`
 * field on an adjust adds the right side of the cell back, so aligned glyphs
 * get the same 40 + 40 unit gap as the Python script.
 *
 * Classic script (no modules) so the page also works from file://.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});
  const SIDE_BEARING = 40;
  const MIN_ADVANCE = (global.Fluorine && global.Fluorine.MIN_ADVANCE_WIDTH) || 200;
  const MAX_ADVANCE = 4000;

  function isHanzi(character) {
    if (typeof character !== 'string' || !character) return false;
    const codePoint = character.codePointAt(0);
    return (codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
      (codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
      (codePoint >= 0xf900 && codePoint <= 0xfaff);
  }

  function median(values) {
    const sorted = values.slice().sort(function (a, b) { return a - b; });
    if (!sorted.length) return 0;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function finite(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  /**
   * Compute aligned adjust values for a set of glyphs.
   *
   * @param {Array<{key: string, character?: string, adjust?: object, bounds: object}>} entries
   *   `bounds` is the glyph's current ink bounds (already reflecting `adjust`)
   *   in font units: {x, y, width, height}.
   * @param {{sideBearing?: number, minAdvance?: number, maxAdvance?: number, centerY?: number}} [options]
   * @returns {Array<{key: string, character: string, adjust: object, centerY: number, targetAdvance: number}>}
   */
  function alignEntries(entries, options) {
    const opts = options || {};
    const sideBearing = finite(opts.sideBearing, SIDE_BEARING);
    const minAdvance = finite(opts.minAdvance, MIN_ADVANCE);
    const maxAdvance = finite(opts.maxAdvance, MAX_ADVANCE);
    const usable = [];
    for (const entry of entries || []) {
      if (!entry || !entry.bounds) continue;
      const bounds = entry.bounds;
      if (!(bounds.width > 0) || !(bounds.height > 0)) continue;
      if (entry.character !== undefined && !isHanzi(entry.character)) continue;
      usable.push(entry);
    }
    if (!usable.length) return [];

    const centers = usable.map(function (entry) {
      return entry.bounds.y + entry.bounds.height / 2;
    });
    const centerY = Number.isFinite(Number(opts.centerY)) ? Number(opts.centerY) : median(centers);

    return usable.map(function (entry) {
      const bounds = entry.bounds;
      const width = bounds.width;
      const current = entry.adjust || {};
      const targetAdvance = Math.min(maxAdvance,
        Math.max(minAdvance, Math.ceil(width) + 2 * sideBearing));
      const targetCenterX = targetAdvance / 2;
      const deltaX = targetCenterX - (bounds.x + width / 2);
      const deltaY = centerY - (bounds.y + bounds.height / 2);
      const trailing = Math.max(0, targetAdvance - (targetCenterX + width / 2));
      return {
        key: entry.key,
        character: entry.character !== undefined ? entry.character : entry.key,
        centerY: centerY,
        targetAdvance: targetAdvance,
        adjust: {
          dx: round2(finite(current.dx, 0) + deltaX),
          dy: round2(finite(current.dy, 0) + deltaY),
          // Alignment never resizes the glyph.
          scale: finite(current.scale, 1),
          trailing: round2(trailing),
        },
      };
    });
  }

  // Compare bearings in font units, independent of zoom and vertical overflow.
  function horizontalDrift(glyph) {
    if (!glyph || !glyph.bounds || !(glyph.bounds.width > 0)) return '';
    const left = glyph.bounds.x;
    const right = glyph.advanceWidth - left - glyph.bounds.width;
    if (left < -SIDE_BEARING) return '左';
    if (right < -SIDE_BEARING) return '右';
    const difference = left - right;
    if (Math.abs(difference) < 3 * SIDE_BEARING) return '';
    return difference > 0 ? '右' : '左';
  }

  Fluorine.GlyphAligner = {
    horizontalDrift,
    SIDE_BEARING: SIDE_BEARING,
    isHanzi: isHanzi,
    median: median,
    alignEntries: alignEntries,
  };
})(typeof window !== 'undefined' ? window : globalThis);
