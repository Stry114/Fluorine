/*
 * Port of Sources/FluorineCore/StrokeGeometry.swift.
 * Coordinates are plain {x, y} objects. Behaviour matches the Swift original,
 * including the "clockwise, closed TrueType-friendly ribbon" outline.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});

  const fontAscender = 900;
  const fontDescender = -150;
  const emUnits = 1000;

  function subtract(lhs, rhs) {
    return { x: lhs.x - rhs.x, y: lhs.y - rhs.y };
  }

  function removeNearDuplicates(points, threshold) {
    const result = [];
    const squaredThreshold = threshold * threshold;
    for (const point of points) {
      const last = result.length ? result[result.length - 1] : null;
      if (!last) {
        result.push(point);
        continue;
      }
      const dx = point.x - last.x;
      const dy = point.y - last.y;
      if (dx * dx + dy * dy >= squaredThreshold) {
        result.push(point);
      }
    }
    return result;
  }

  function resample(points, spacing) {
    if (points.length <= 1) return points.slice();
    const output = [points[0]];
    for (let index = 0; index < points.length - 1; index += 1) {
      const start = points[index];
      const end = points[index + 1];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const length = Math.hypot(dx, dy);
      if (length <= 0.001) continue;
      const steps = Math.max(1, Math.ceil(length / spacing));
      for (let step = 1; step <= steps; step += 1) {
        const progress = step / steps;
        output.push({
          x: start.x + dx * progress,
          y: start.y + dy * progress,
        });
      }
    }
    return output;
  }

  function movingAverage(points) {
    if (points.length < 3) return points.slice();
    const result = points.slice();
    for (let index = 1; index < points.length - 1; index += 1) {
      result[index] = {
        x: (points[index - 1].x + 2 * points[index].x + points[index + 1].x) / 4,
        y: (points[index - 1].y + 2 * points[index].y + points[index + 1].y) / 4,
      };
    }
    return result;
  }

  function perpendicularDistance(point, lineStart, lineEnd) {
    const dx = lineEnd.x - lineStart.x;
    const dy = lineEnd.y - lineStart.y;
    const lengthSquared = dx * dx + dy * dy;
    if (lengthSquared < 0.0001) {
      return Math.hypot(point.x - lineStart.x, point.y - lineStart.y);
    }
    const cross = Math.abs(
      dy * point.x - dx * point.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x
    );
    return cross / Math.sqrt(lengthSquared);
  }

  function simplifyRDP(points, tolerance) {
    if (points.length <= 2) return points.slice();
    const keep = new Array(points.length).fill(false);
    keep[0] = true;
    keep[points.length - 1] = true;

    const ranges = [[0, points.length - 1]];
    while (ranges.length) {
      const range = ranges.pop();
      const start = range[0];
      const end = range[1];
      if (end <= start + 1) continue;
      let maxDistance = 0;
      let farthest = start;
      for (let index = start + 1; index < end; index += 1) {
        const distance = perpendicularDistance(
          points[index],
          points[start],
          points[end]
        );
        if (distance > maxDistance) {
          maxDistance = distance;
          farthest = index;
        }
      }
      if (maxDistance > tolerance) {
        keep[farthest] = true;
        ranges.push([start, farthest]);
        ranges.push([farthest, end]);
      }
    }

    return points.filter(function (point, index) {
      return keep[index];
    });
  }

  function signedArea(polygon) {
    if (polygon.length <= 2) return 0;
    let area = 0;
    for (let index = 0; index < polygon.length; index += 1) {
      const a = polygon[index];
      const b = polygon[(index + 1) % polygon.length];
      area += a.x * b.y - b.x * a.y;
    }
    return area / 2;
  }

  function circleContour(center, radius, segments) {
    const result = [];
    for (let index = 0; index < segments; index += 1) {
      const angle = (-2 * Math.PI * index) / segments;
      result.push({
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      });
    }
    return result;
  }

  function appendArc(
    output,
    center,
    startVector,
    radius,
    clockwise,
    includeStart,
    includeEnd,
    segments
  ) {
    const safeSegments = Math.max(2, segments);
    const startAngle = Math.atan2(startVector.y, startVector.x);
    const direction = clockwise ? -1 : 1;

    for (let step = 0; step <= safeSegments; step += 1) {
      if (!includeStart && step === 0) continue;
      if (!includeEnd && step === safeSegments) continue;
      const progress = step / safeSegments;
      const angle = startAngle + direction * Math.PI * progress;
      output.push({
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      });
    }
  }

  // `radius` may be a number (uniform, Swift-parity) or a per-point array
  // (pressure-modulated width, web notebook path).
  function radiusAt(radius, index) {
    if (Array.isArray(radius)) {
      const value = radius[Math.min(index, radius.length - 1)];
      return Number.isFinite(value) ? value : 0;
    }
    return radius;
  }

  // roundJoin=false keeps the legacy miter joins (byte-parity with Swift).
  // roundJoin=true replaces miter spikes with circular arcs of exactly the local
  // radius, so tight corners / pen-lift backtracks cannot produce sharp spikes.
  function offsetBoundary(points, normals, radius, side, roundJoin) {
    const output = [];
    for (let index = 0; index < points.length; index += 1) {
      const point = points[index];
      const r = radiusAt(radius, index);
      if (index === 0) {
        output.push({
          x: point.x + normals[0].x * r * side,
          y: point.y + normals[0].y * r * side,
        });
      } else if (index === points.length - 1) {
        const n = normals[normals.length - 1];
        output.push({ x: point.x + n.x * r * side, y: point.y + n.y * r * side });
      } else if (roundJoin) {
        const a = normals[index - 1];
        const b = normals[index];
        const startAngle = Math.atan2(a.y, a.x);
        let delta = Math.atan2(b.y, b.x) - startAngle;
        while (delta > Math.PI) delta -= 2 * Math.PI;
        while (delta < -Math.PI) delta += 2 * Math.PI;
        const steps = Math.max(2, Math.ceil(Math.abs(delta) / (Math.PI / 8)));
        for (let step = 0; step <= steps; step += 1) {
          const angle = startAngle + delta * (step / steps);
          output.push({
            x: point.x + Math.cos(angle) * r * side,
            y: point.y + Math.sin(angle) * r * side,
          });
        }
      } else {
        const previous = normals[index - 1];
        const next = normals[index];
        const sum = { x: previous.x + next.x, y: previous.y + next.y };
        const sumLength = Math.hypot(sum.x, sum.y);
        let normal;
        let scale;
        if (sumLength < 0.01) {
          normal = next;
          scale = r;
        } else {
          normal = { x: sum.x / sumLength, y: sum.y / sumLength };
          const projection = normal.x * previous.x + normal.y * previous.y;
          scale = Math.min(r * 2, r / Math.max(0.25, projection));
        }
        output.push({
          x: point.x + normal.x * scale * side,
          y: point.y + normal.y * scale * side,
        });
      }
    }
    return output;
  }

  function outlineContour(centerline, radius, capSegments, roundJoin) {
    const resolvedCapSegments = capSegments === undefined ? 8 : capSegments;
    let points;
    let resolvedRadius;
    if (Array.isArray(radius)) {
      // Dedup points and their radii together so indices stay aligned.
      const keptPoints = [];
      const keptRadii = [];
      for (let index = 0; index < centerline.length; index += 1) {
        const last = keptPoints[keptPoints.length - 1];
        const point = centerline[index];
        if (!last || Math.hypot(point.x - last.x, point.y - last.y) >= 0.5) {
          keptPoints.push(point);
          keptRadii.push(radius[index]);
        }
      }
      points = keptPoints;
      resolvedRadius = keptRadii;
    } else {
      resolvedRadius = radius === undefined ? 38 : radius;
      points = removeNearDuplicates(centerline, 0.5);
    }
    if (!points.length) return [];

    if (points.length === 1) {
      return circleContour(points[0], radiusAt(resolvedRadius, 0) * 1.15, 12);
    }

    const segmentNormals = [];
    for (let index = 0; index < points.length - 1; index += 1) {
      const vector = subtract(points[index + 1], points[index]);
      const length = Math.max(0.0001, Math.hypot(vector.x, vector.y));
      const tangent = { x: vector.x / length, y: vector.y / length };
      segmentNormals.push({ x: -tangent.y, y: tangent.x });
    }

    const left = offsetBoundary(points, segmentNormals, resolvedRadius, 1, roundJoin);
    const right = offsetBoundary(points, segmentNormals, resolvedRadius, -1, roundJoin);

    let contour = [];
    for (const point of left) contour.push(point);

    const endNormal = segmentNormals[segmentNormals.length - 1];
    appendArc(
      contour,
      points[points.length - 1],
      endNormal,
      radiusAt(resolvedRadius, points.length - 1),
      true,
      false,
      true,
      resolvedCapSegments
    );

    if (right.length >= 2) {
      for (let index = right.length - 2; index >= 0; index -= 1) {
        contour.push(right[index]);
      }
    }

    const startNormal = segmentNormals[0];
    appendArc(
      contour,
      points[0],
      { x: -startNormal.x, y: -startNormal.y },
      radiusAt(resolvedRadius, 0),
      true,
      false,
      false,
      resolvedCapSegments
    );

    contour = removeNearDuplicates(contour, 0.2);
    if (signedArea(contour) > 0) {
      contour.reverse();
    }
    return contour;
  }

  const StrokeGeometry = {
    fontAscender: fontAscender,
    fontDescender: fontDescender,
    emUnits: emUnits,

    mapToFontCoordinates: function (stroke, trackpadSize) {
      const guide = Fluorine.WritingGuide.square(trackpadSize);
      return stroke.points.map(function (point) {
        const u = (point.x - guide.x) / guide.width;
        const v = (point.y - guide.y) / guide.height;
        return {
          x: 120 + u * 640,
          y: 100 + v * 760,
        };
      });
    },

    prepareCenterline: function (
      input,
      smoothingPasses,
      simplificationTolerance,
      resamplingSpacing
    ) {
      const passes = smoothingPasses === undefined ? 2 : smoothingPasses;
      const tolerance = simplificationTolerance === undefined ? 4 : simplificationTolerance;
      const spacing = resamplingSpacing === undefined ? 8 : resamplingSpacing;
      let points = removeNearDuplicates(input, 1.5);
      if (points.length <= 1) return points;

      points = resample(points, Math.max(2, spacing));
      if (points.length <= 2) return points;

      for (let pass = 0; pass < passes; pass += 1) {
        points = movingAverage(points);
        points = removeNearDuplicates(points, 1.5);
      }

      const simplified = simplifyRDP(points, tolerance);
      return simplified.length ? simplified : points;
    },

    outlineContour: function (centerline, radius, capSegments, roundJoin) {
      return outlineContour(centerline, radius, capSegments, roundJoin);
    },

    signedArea: signedArea,
  };

  Fluorine.StrokeGeometry = StrokeGeometry;
})(typeof window !== 'undefined' ? window : globalThis);
