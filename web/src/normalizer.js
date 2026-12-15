/*
 * Port of Sources/FluorineCore/GlyphMetricsNormalizer.swift.
 * The per-character metric profiles are intentionally kept identical to the
 * native app so a glyph exported from the web has the same metrics.
 */
(function (global) {
  'use strict';

  const Fluorine = global.Fluorine || (global.Fluorine = {});
  const StrokeGeometry = Fluorine.StrokeGeometry;

  function fitHeight(targetHeight) {
    return { kind: 'fitHeight', target: targetHeight };
  }
  function fitMaxDimension(targetDimension) {
    return { kind: 'fitMaxDimension', target: targetDimension };
  }
  function bottom(baseline) {
    return { kind: 'bottom', value: baseline };
  }
  function top(t) {
    return { kind: 'top', value: t };
  }
  function opticalCenter(centerY) {
    return { kind: 'opticalCenter', value: centerY };
  }

  function makeProfile(options) {
    return {
      scalePolicy: options.scalePolicy,
      verticalAnchor: options.verticalAnchor,
      maxInkWidth: options.maxInkWidth,
      minAdvance: options.minAdvance,
      fixedAdvance: options.fixedAdvance === undefined ? null : options.fixedAdvance,
      sideBearing: options.sideBearing,
      opticalXFactor: options.opticalXFactor,
      usesOpticalXCenter: options.usesOpticalXCenter,
    };
  }

  function punctuationProfile(dimension, centerYValue, advance, sideBearing) {
    return makeProfile({
      scalePolicy: fitMaxDimension(dimension),
      verticalAnchor: opticalCenter(centerYValue),
      maxInkWidth: dimension,
      minAdvance: advance,
      fixedAdvance: advance,
      sideBearing: sideBearing,
      opticalXFactor: 1,
      usesOpticalXCenter: true,
    });
  }

  const genericProfile = makeProfile({
    scalePolicy: fitMaxDimension(650),
    verticalAnchor: opticalCenter(480),
    maxInkWidth: 700,
    minAdvance: 420,
    fixedAdvance: null,
    sideBearing: 28,
    opticalXFactor: 0.35,
    usesOpticalXCenter: false,
  });

  function profileFor(character) {
    if (!Fluorine.isSingleScalar(character)) {
      return genericProfile;
    }
    const codePoint = character.codePointAt(0);
    if (isCJK(codePoint)) {
      return makeProfile({
        scalePolicy: fitMaxDimension(880),
        verticalAnchor: opticalCenter(500),
        maxInkWidth: 880,
        minAdvance: 200,
        fixedAdvance: null,
        sideBearing: 28,
        opticalXFactor: 0.6,
        usesOpticalXCenter: true,
      });
    }

    if ((codePoint >= 0x41 && codePoint <= 0x5a) || (codePoint >= 0x30 && codePoint <= 0x39)) {
      return makeProfile({
        scalePolicy: fitHeight(640),
        verticalAnchor: bottom(100),
        maxInkWidth: 760,
        minAdvance: 320,
        fixedAdvance: null,
        sideBearing: 28,
        opticalXFactor: 0.35,
        usesOpticalXCenter: false,
      });
    }

    switch (character) {
      case 'b': case 'd': case 'f': case 'h': case 'k': case 'l': case 't':
        return makeProfile({
          scalePolicy: fitHeight(700),
          verticalAnchor: bottom(100),
          maxInkWidth: 740,
          minAdvance: 260,
          fixedAdvance: null,
          sideBearing: 24,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case 'a': case 'c': case 'e': case 'm': case 'n': case 'o': case 'r':
      case 's': case 'u': case 'v': case 'w': case 'x': case 'z':
        return makeProfile({
          scalePolicy: fitHeight(470),
          verticalAnchor: bottom(100),
          maxInkWidth: 720,
          minAdvance: 300,
          fixedAdvance: null,
          sideBearing: 24,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case 'g': case 'p': case 'q': case 'y':
        return makeProfile({
          scalePolicy: fitHeight(720),
          verticalAnchor: top(570),
          maxInkWidth: 720,
          minAdvance: 320,
          fixedAdvance: null,
          sideBearing: 24,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case 'i':
        return makeProfile({
          scalePolicy: fitHeight(650),
          verticalAnchor: bottom(100),
          maxInkWidth: 420,
          minAdvance: 200,
          fixedAdvance: null,
          sideBearing: 20,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case 'j':
        return makeProfile({
          scalePolicy: fitHeight(870),
          verticalAnchor: top(780),
          maxInkWidth: 480,
          minAdvance: 220,
          fixedAdvance: null,
          sideBearing: 20,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case '.':
        return punctuationProfile(130, 175, 240, 60);
      case ',':
        return punctuationProfile(210, 180, 240, 55);
      case "'":
        return punctuationProfile(280, 650, 260, 60);
      case '"':
        return punctuationProfile(300, 640, 340, 60);
      case ':':
        return punctuationProfile(430, 300, 260, 60);
      case ';':
        return punctuationProfile(500, 270, 260, 55);
      case '!':
        return makeProfile({
          scalePolicy: fitHeight(640),
          verticalAnchor: bottom(100),
          maxInkWidth: 220,
          minAdvance: 240,
          fixedAdvance: null,
          sideBearing: 32,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case '?':
        return makeProfile({
          scalePolicy: fitHeight(640),
          verticalAnchor: bottom(100),
          maxInkWidth: 480,
          minAdvance: 420,
          fixedAdvance: null,
          sideBearing: 28,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case '(': case ')':
        return makeProfile({
          scalePolicy: fitHeight(700),
          verticalAnchor: top(790),
          maxInkWidth: 260,
          minAdvance: 280,
          fixedAdvance: null,
          sideBearing: 32,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case '-':
        return punctuationProfile(430, 400, 440, 50);
      case '_':
        return punctuationProfile(430, 50, 480, 50);
      case '+': case '=':
        return punctuationProfile(480, 380, 500, 45);
      case '/':
        return makeProfile({
          scalePolicy: fitHeight(700),
          verticalAnchor: top(790),
          maxInkWidth: 500,
          minAdvance: 440,
          fixedAdvance: null,
          sideBearing: 28,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case '、': case '。': case '，':
        return punctuationProfile(190, 190, 360, 40);
      case '：':
        return punctuationProfile(300, 280, 380, 50);
      case '；':
        return punctuationProfile(350, 260, 400, 50);
      case '！': case '？':
        return punctuationProfile(520, 360, 480, 50);
      case '（': case '）': case '【': case '】': case '《': case '》':
      case '「': case '」': case '『': case '』': case '〈': case '〉':
        return makeProfile({
          scalePolicy: fitHeight(700),
          verticalAnchor: top(790),
          maxInkWidth: 300,
          minAdvance: 300,
          fixedAdvance: null,
          sideBearing: 32,
          opticalXFactor: 0.35,
          usesOpticalXCenter: false,
        });
      case '—':
        return punctuationProfile(500, 380, 600, 40);
      case '…':
        return punctuationProfile(300, 160, 500, 40);
      case '·':
        return punctuationProfile(140, 420, 280, 40);
      case '～':
        return punctuationProfile(420, 380, 540, 40);
      default:
        if (/\p{P}/u.test(character)) {
          return punctuationProfile(320, 300, 420, 40);
        }
        return genericProfile;
    }
  }

  function isCJK(codepoint) {
    return (
      (codepoint >= 0x3400 && codepoint <= 0x4dbf) ||
      (codepoint >= 0x4e00 && codepoint <= 0x9fff) ||
      (codepoint >= 0xf900 && codepoint <= 0xfaff)
    );
  }

  function boundsOf(contours) {
    const points = [];
    for (const contour of contours) {
      for (const point of contour) points.push(point);
    }
    if (!points.length) {
      return { x: 0, y: 0, width: 0, height: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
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
    return {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      minX: minX,
      maxX: maxX,
      minY: minY,
      maxY: maxY,
    };
  }

  function opticalCentroid(contours) {
    let weightedX = 0;
    let weightedY = 0;
    let totalWeight = 0;

    for (const contour of contours) {
      if (contour.length < 3) continue;
      let doubleArea = 0;
      let numeratorX = 0;
      let numeratorY = 0;

      for (let index = 0; index < contour.length; index += 1) {
        const current = contour[index];
        const next = contour[(index + 1) % contour.length];
        const cross = current.x * next.y - next.x * current.y;
        doubleArea += cross;
        numeratorX += (current.x + next.x) * cross;
        numeratorY += (current.y + next.y) * cross;
      }

      const signedArea = doubleArea / 2;
      if (!(Math.abs(signedArea) > 0.01)) continue;
      const centroidX = numeratorX / (6 * signedArea);
      const centroidY = numeratorY / (6 * signedArea);
      const weight = Math.abs(signedArea);
      weightedX += centroidX * weight;
      weightedY += centroidY * weight;
      totalWeight += weight;
    }

    if (!(totalWeight > 0.01)) {
      const bounds = boundsOf(contours);
      return {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2,
      };
    }
    return {
      x: weightedX / totalWeight,
      y: weightedY / totalWeight,
    };
  }

  function centerlineScale(profile, width, height, strokeRadius, fitMaxDimensionOverride) {
    if (width < 0.5 && height < 0.5) {
      return 1;
    }
    const brushAllowance = 2 * strokeRadius;
    if (profile.scalePolicy.kind === 'fitHeight') {
      const targetHeight = profile.scalePolicy.target;
      const availableHeight = Math.max(1, targetHeight - brushAllowance);
      const availableWidth = Math.max(1, profile.maxInkWidth - brushAllowance);
      return Math.min(
        availableHeight / Math.max(1, height),
        availableWidth / Math.max(1, width)
      );
    }
    const targetDimension = fitMaxDimensionOverride === undefined || fitMaxDimensionOverride === null
      ? profile.scalePolicy.target
      : fitMaxDimensionOverride;
    const available = Math.max(1, targetDimension - brushAllowance);
    return available / Math.max(1, Math.max(width, height));
  }

  function normalize(character, strokes, trackpadSize, strokeRadius) {
    const radiusInput = strokeRadius === undefined ? 22 : strokeRadius;
    const profile = profileFor(character);
    const centerlines = [];
    const nonEmptyStrokes = [];

    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      const mapped = StrokeGeometry.mapToFontCoordinates(stroke, trackpadSize);
      const centerline = StrokeGeometry.prepareCenterline(mapped);
      if (!centerline.length) continue;
      centerlines.push(centerline);
      nonEmptyStrokes.push(stroke);
    }
    if (!centerlines.length) return null;

    const initialBounds = boundsOf(centerlines);
    const initialWidth = Math.max(0.001, initialBounds.width);
    const initialHeight = Math.max(0.001, initialBounds.height);
    const scalars = Array.from(character);
    const isCJKTarget = scalars.length === 1 && isCJK(character.codePointAt(0));
    // CJK glyphs are not all forced into the same square: target size
    // follows the original written scale, and simpler glyphs (less total
    // stroke length relative to their extent) are enlarged less.
    let fitMaxDimensionOverride = null;
    if (isCJKTarget) {
      const rawExtent = Math.max(initialWidth, initialHeight);
      let rawLength = 0;
      for (const centerline of centerlines) {
        for (let index = 1; index < centerline.length; index += 1) {
          rawLength += Math.hypot(
            centerline[index].x - centerline[index - 1].x,
            centerline[index].y - centerline[index - 1].y
          );
        }
      }
      const complexity = rawLength / Math.max(1, rawExtent);
      const complexityFactor = Math.min(1.06, Math.max(0.88, 0.88 + 0.045 * complexity));
      let target = 880 * complexityFactor;
      if (rawExtent < 380) {
        target *= Math.sqrt(Math.max(0.01, rawExtent / 380));
      }
      fitMaxDimensionOverride = Math.min(940, Math.max(200, target));
    }
    const scale = centerlineScale(
      profile,
      initialWidth,
      initialHeight,
      radiusInput,
      fitMaxDimensionOverride
    );
    const scaledCenterlines = centerlines.map(function (centerline) {
      return centerline.map(function (point) {
        return { x: point.x * scale, y: point.y * scale };
      });
    });

    const allStrokesAreDots = nonEmptyStrokes.every(function (stroke) {
      return stroke.points.length === 1;
    });
    let radius;
    if (allStrokesAreDots) {
      if (profile.scalePolicy.kind === 'fitHeight') {
        radius = Math.max(radiusInput, profile.scalePolicy.target / 2.3);
      } else {
        const resolvedTarget = fitMaxDimensionOverride === null
          ? profile.scalePolicy.target
          : fitMaxDimensionOverride;
        radius = Math.max(radiusInput, resolvedTarget / 2.3);
      }
    } else {
      radius = radiusInput;
    }

    const originalContours = [];
    for (const centerline of scaledCenterlines) {
      const contour = StrokeGeometry.outlineContour(centerline, radius);
      if (contour.length >= 3) {
        originalContours.push(contour);
      }
    }
    if (!originalContours.length) return null;

    // Miter joins can extend a few units beyond the nominal brush radius.
    // Apply a final fit correction so the measured ink box is exact.
    const unlimitedBounds = boundsOf(originalContours);
    let correction;
    if (profile.scalePolicy.kind === 'fitHeight') {
      correction = Math.min(
        1,
        profile.scalePolicy.target / Math.max(0.001, unlimitedBounds.height)
      );
    } else {
      const resolvedTarget = fitMaxDimensionOverride === null
        ? profile.scalePolicy.target
        : fitMaxDimensionOverride;
      correction = Math.min(
        1,
        resolvedTarget /
          Math.max(0.001, Math.max(unlimitedBounds.width, unlimitedBounds.height))
      );
    }
    const scaledContours = originalContours.map(function (contour) {
      return contour.map(function (point) {
        return { x: point.x * correction, y: point.y * correction };
      });
    });
    const scaledBounds = boundsOf(scaledContours);
    const scaledCentroid = opticalCentroid(scaledContours);
    const bboxCenterX = (scaledBounds.minX + scaledBounds.maxX) / 2;
    const centroidOffsetX = scaledCentroid.x - bboxCenterX;

    let advance;
    if (profile.fixedAdvance !== null) {
      advance = profile.fixedAdvance;
    } else {
      const opticalRoom = Math.min(
        16,
        2 * profile.opticalXFactor * Math.abs(centroidOffsetX)
      );
      const computed = Math.ceil(
        scaledBounds.width + 2 * profile.sideBearing + opticalRoom
      );
      advance = Math.min(1000, Math.max(profile.minAdvance, computed));
    }

    const centeredTranslationX = advance / 2 - bboxCenterX;
    let desiredTranslationX;
    if (profile.usesOpticalXCenter) {
      desiredTranslationX = advance / 2 - scaledCentroid.x;
    } else {
      desiredTranslationX =
        centeredTranslationX - profile.opticalXFactor * centroidOffsetX;
    }

    const minimumTranslationX = profile.sideBearing - scaledBounds.minX;
    const maximumTranslationX = advance - profile.sideBearing - scaledBounds.maxX;
    let translationX;
    if (minimumTranslationX <= maximumTranslationX) {
      translationX = Math.min(
        maximumTranslationX,
        Math.max(minimumTranslationX, desiredTranslationX)
      );
    } else {
      translationX = centeredTranslationX;
    }

    let translationY;
    if (profile.verticalAnchor.kind === 'bottom') {
      translationY = profile.verticalAnchor.value - scaledBounds.minY;
    } else if (profile.verticalAnchor.kind === 'top') {
      translationY = profile.verticalAnchor.value - scaledBounds.maxY;
    } else {
      translationY = profile.verticalAnchor.value - scaledCentroid.y;
    }

    const translated = scaledContours.map(function (contour) {
      return contour.map(function (point) {
        return { x: point.x + translationX, y: point.y + translationY };
      });
    });
    const finalBounds = boundsOf(translated);
    const finalCentroid = opticalCentroid(translated);

    return {
      contours: translated,
      advanceWidth: clampU16(roundHalfAwayFromZero(advance)),
      bounds: {
        x: finalBounds.minX,
        y: finalBounds.minY,
        width: finalBounds.width,
        height: finalBounds.height,
      },
      centroid: finalCentroid,
    };
  }

  function roundHalfAwayFromZero(value) {
    if (value === 0) return 0;
    const sign = value < 0 ? -1 : 1;
    return sign * Math.floor(Math.abs(value) + 0.5);
  }

  function clampU16(value) {
    if (value < 0) return 0;
    if (value > 65535) return 65535;
    return Math.trunc(value);
  }

  Fluorine.GlyphMetricsNormalizer = {
    normalize: normalize,
  };
  Fluorine.roundHalfAwayFromZero = roundHalfAwayFromZero;
  Fluorine.clampU16 = clampU16;
})(typeof window !== 'undefined' ? window : globalThis);
