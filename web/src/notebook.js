/*
 * Notebook writing geometry for the web app.
 *
 * Unlike GlyphMetricsNormalizer (the native auto-correction port), this module
 * does NOT re-center, re-scale or re-baseline a glyph. Strokes are captured
 * directly in font space relative to the notebook cell: the cell's left edge is
 * x = 0 and the notebook baseline (bottom rule) is y = 0, with 1000 units per
 * cell edge (1 em). Whatever the user writes is preserved as-is; the only
 * changes are the explicit per-glyph fine-tuning sliders (dx / dy / scale).
 *
 * Classic script (no modules) so the page also works from file://.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});
  const StrokeGeometry = Fluorine.StrokeGeometry;

  // Horizontal arrangement: the collision box (advance) ends exactly at the
  // ink's right edge, which is also where the next glyph's collision box begins.
  // The written horizontal position (left side bearing) is never shifted, and no
  // extra right bearing is added, so consecutive glyphs pack exactly as written.
  const MAX_ADVANCE = 4000;
  const MIN_ADVANCE = (global.Fluorine && global.Fluorine.MIN_ADVANCE_WIDTH) || 200;

  function clampAdjust(adjust) {
    const source = adjust || {};
    const dx = Number(source.dx);
    const dy = Number(source.dy);
    const scale = Number(source.scale);
    const trailing = Number(source.trailing);
    // Off-centre outlines can require more travel than a manual nudge.
    const limit = trailing > 0 ? MAX_ADVANCE : 600;
    return {
      dx: Number.isFinite(dx) ? Math.min(limit, Math.max(-limit, dx)) : 0,
      dy: Number.isFinite(dy) ? Math.min(limit, Math.max(-limit, dy)) : 0,
      scale: Number.isFinite(scale) ? Math.min(2, Math.max(0.3, scale)) : 1,
      // Optional white space after the ink (before the next glyph's origin),
      // used by the auto-alignment action. Zero keeps the historic rule
      // "advance = ink right edge" for every existing glyph.
      trailing: Number.isFinite(trailing) ? Math.min(2000, Math.max(0, trailing)) : 0,
    };
  }

  function defaultAdjust() {
    return { dx: 0, dy: 0, scale: 1, trailing: 0 };
  }

  // Apple Pencil pressure -> stroke-width multiplier (missing pressure = neutral).
  function pressureFactor(pressure) {
    if (!Number.isFinite(pressure)) return 1;
    return Math.min(1, Math.max(0.2, 0.4 + 0.6 * pressure));
  }

  // Per-centerline-point brush radius from the nearest captured sample's pressure,
  // lightly smoothed so light connecting drags stay thin instead of being
  // thickened into a uniform solid ribbon.
  function radiiFor(centerline, originalPoints, baseRadius) {
    const raw = centerline.map(function (point) {
      let best = null;
      let bestDistance = Infinity;
      for (const original of originalPoints) {
        const d = Math.hypot(point.x - original.x, point.y - original.y);
        if (d < bestDistance) {
          bestDistance = d;
          best = original;
        }
      }
      return baseRadius * pressureFactor(best ? best.pressure : undefined);
    });
    const smoothed = raw.slice();
    for (let index = 1; index < raw.length - 1; index += 1) {
      smoothed[index] = (raw[index - 1] + 2 * raw[index] + raw[index + 1]) / 4;
    }
    return smoothed;
  }

  function boundsOfPoints(points) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const point of points) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
    if (!Number.isFinite(minX)) {
      return { minX: 0, maxX: 0, minY: 0, maxY: 0, width: 0, height: 0 };
    }
    return {
      minX: minX,
      maxX: maxX,
      minY: minY,
      maxY: maxY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  function boundsOfContours(contours) {
    const points = [];
    for (const contour of contours) {
      for (const point of contour) points.push(point);
    }
    return boundsOfPoints(points);
  }

  // Transform a font-space point with the fine-tuning sliders. Scaling keeps the
  // raw ink's horizontal centre and the baseline fixed, so enlarging a character
  // grows it up from the line instead of drifting; dx / dy then translate.
  function transformPoint(point, centerX, adjust) {
    return {
      x: (point.x - centerX) * adjust.scale + centerX + adjust.dx,
      y: point.y * adjust.scale + adjust.dy,
    };
  }

  function adjustImportedGlyph(glyph, value) {
    const adjust = clampAdjust(value);
    if (!adjust.dx && !adjust.dy && adjust.scale === 1 && !adjust.trailing) return glyph;
    const raw = boundsOfContours(glyph.contours);
    const pivotX = (raw.minX + raw.maxX) / 2;
    const contours = glyph.contours.map(contour =>
      contour.map(point => transformPoint(point, pivotX, adjust)));
    // Aligned outlines use the actual ink edge, not the original font's advance.
    const right = adjust.trailing
      ? pivotX + adjust.dx + raw.width * adjust.scale / 2 + adjust.trailing
      : glyph.advanceWidth * adjust.scale + adjust.dx;
    const advanceWidth = Math.max(MIN_ADVANCE, Math.min(MAX_ADVANCE, Math.round(right)));
    return { character: glyph.character, contours, advanceWidth, adjust };
  }

  // Build export-ready metrics from font-space strokes. `strokes` points are
  // already {x, y} in font units (cell left = 0, baseline = 0, y up).
  // Pen lifts often leave a tiny sharp backtrack at a stroke's start/end. Those
  // reversals read as clipped spikes once outlined, so trim them before outlining.
  function trimLiftHooks(centerline) {
    const pts = centerline.slice();
    const reversal = function (a, b, c) {
      const v1 = { x: b.x - a.x, y: b.y - a.y };
      const v2 = { x: c.x - b.x, y: c.y - b.y };
      const l1 = Math.hypot(v1.x, v1.y);
      const l2 = Math.hypot(v2.x, v2.y);
      const dot = (v1.x * v2.x + v1.y * v2.y) / Math.max(1e-6, l1 * l2);
      return { dot: dot, l1: l1, l2: l2 };
    };
    for (let guard = 0; guard < 2 && pts.length >= 3; guard += 1) {
      const n = pts.length;
      const r = reversal(pts[n - 3], pts[n - 2], pts[n - 1]);
      if (r.dot < -0.5 && r.l2 < r.l1) pts.pop();
      else break;
    }
    for (let guard = 0; guard < 2 && pts.length >= 3; guard += 1) {
      const r = reversal(pts[0], pts[1], pts[2]);
      if (r.dot < -0.5 && r.l1 < r.l2) pts.shift();
      else break;
    }
    return pts;
  }

  function buildGlyph(strokes, strokeWidth, adjust) {
    const radius = Math.max(1, (Number(strokeWidth) || 28) / 2);
    const resolvedAdjust = clampAdjust(adjust);
    const centerlines = [];
    const rawPoints = [];
    const strokesByCenterline = new Map();
    for (const stroke of strokes || []) {
      if (!stroke || !Array.isArray(stroke.points) || !stroke.points.length) continue;
      const centerline = trimLiftHooks(StrokeGeometry.prepareCenterline(stroke.points));
      if (!centerline.length) continue;
      centerlines.push(centerline);
      strokesByCenterline.set(centerline, stroke.points);
      for (const point of centerline) rawPoints.push(point);
    }
    if (!centerlines.length) return null;

    const rawBounds = boundsOfPoints(rawPoints);
    const centerX = (rawBounds.minX + rawBounds.maxX) / 2;

    const contours = [];
    for (const centerline of centerlines) {
      // Round joins + pressure-modulated per-point radius (web-only): light
      // connecting drags stay thin, tight corners cannot spike, and the exported
      // glyph matches the pressure seen in the live preview.
      const source = strokesByCenterline.get(centerline);
      const radii = radiiFor(centerline, source, radius);
      const outline = StrokeGeometry.outlineContour(centerline, radii, undefined, true);
      if (outline.length < 3) continue;
      contours.push(outline.map(function (point) {
        const transformed = transformPoint(point, centerX, resolvedAdjust);
        return { x: transformed.x, y: transformed.y };
      }));
    }
    if (!contours.length) return null;

    const bounds = boundsOfContours(contours);
    // advance = ink right edge (rounded like the exported integer contours), so
    // the next glyph origin lands exactly on this ink's right edge.
    const advance = Math.min(MAX_ADVANCE,
      Math.max(MIN_ADVANCE, Math.round(bounds.maxX + resolvedAdjust.trailing)));

    return {
      contours: contours,
      advanceWidth: advance,
      bounds: {
        x: bounds.minX,
        y: bounds.minY,
        width: bounds.width,
        height: bounds.height,
      },
      centroid: null,
      adjust: resolvedAdjust,
    };
  }

  // Migrate legacy v2 strokes (stored in WritingGuide square coordinates) into
  // the notebook font space using the same guide→font mapping the old
  // normalizer used, so previously recorded glyphs keep their written geometry.
  function migrateGuideStrokes(strokes, trackpadSize) {
    const size = trackpadSize &&
      Number.isFinite(trackpadSize.width) &&
      Number.isFinite(trackpadSize.height)
      ? trackpadSize
      : { width: 1, height: 1 };
    return (strokes || []).map(function (stroke) {
      const mapped = StrokeGeometry.mapToFontCoordinates(stroke, size);
      return {
        points: mapped.map(function (point, index) {
          const original = stroke.points[index] || {};
          return {
            x: point.x,
            y: point.y,
            time: original.time,
            pressure: original.pressure,
          };
        }),
      };
    });
  }

  // Shrink a stroke before it is stored/saved: keep the simplified/resampled
  // centerline (the same one used for outlining) with each point's nearest raw
  // pressure. Cuts stored point count by ~5-10x, avoiding storage quota issues.
  function compressStroke(stroke) {
    const points = (stroke && stroke.points) || [];
    if (!points.length) return { points: [] };
    function withPressure(p, nearest) {
      const out = { x: Math.round(p.x), y: Math.round(p.y) };
      if (nearest && Number.isFinite(nearest.pressure)) {
        out.pressure = Math.round(nearest.pressure * 100) / 100;
      }
      return out;
    }
    function nearestTo(p) {
      let best = null;
      let bestDistance = Infinity;
      for (const q of points) {
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const d = dx * dx + dy * dy;
        if (d < bestDistance) {
          bestDistance = d;
          best = q;
        }
      }
      return best;
    }
    if (points.length <= 2) {
      return { points: points.map(function (p) { return withPressure(p, p); }) };
    }
    const centerline = StrokeGeometry.prepareCenterline(points);
    if (!centerline.length) return { points: [] };
    if (centerline.length >= points.length) {
      // Sparse stroke: resampling would add points; keep the original samples.
      return { points: points.map(function (p) { return withPressure(p, p); }) };
    }
    return {
      points: centerline.map(function (p) { return withPressure(p, nearestTo(p)); }),
    };
  }

  Fluorine.NotebookMetrics = {
    MAX_ADVANCE: MAX_ADVANCE,
    clampAdjust: clampAdjust,
    defaultAdjust: defaultAdjust,
    pressureFactor: pressureFactor,
    buildGlyph: buildGlyph,
    adjustImportedGlyph: adjustImportedGlyph,
    transformPoint: transformPoint,
    boundsOfContours: boundsOfContours,
    migrateGuideStrokes: migrateGuideStrokes,
    compressStroke: compressStroke,
  };
})(typeof window !== 'undefined' ? window : globalThis);
