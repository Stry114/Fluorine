import CoreGraphics
import Foundation

public struct NormalizedGlyph: Equatable, Sendable {
    public let contours: [[CGPoint]]
    public let advanceWidth: UInt16
    public let bounds: CanvasRect
    public let centroid: CGPoint

    public init(
        contours: [[CGPoint]],
        advanceWidth: UInt16,
        bounds: CanvasRect,
        centroid: CGPoint
    ) {
        self.contours = contours
        self.advanceWidth = advanceWidth
        self.bounds = bounds
        self.centroid = centroid
    }
}

public enum GlyphMetricsNormalizer {
    private enum ScalePolicy {
        case fitHeight(CGFloat)
        case fitMaxDimension(CGFloat)
    }

    private enum VerticalAnchor {
        case bottom(CGFloat)
        case top(CGFloat)
        case opticalCenter(CGFloat)
    }

    private struct Profile {
        var scalePolicy: ScalePolicy
        var verticalAnchor: VerticalAnchor
        var maxInkWidth: CGFloat
        var minAdvance: CGFloat
        var fixedAdvance: CGFloat?
        var sideBearing: CGFloat
        var opticalXFactor: CGFloat
        var usesOpticalXCenter: Bool
    }

    public static func normalize(
        character: String,
        strokes: [Stroke],
        trackpadSize: TrackpadSize,
        strokeRadius: CGFloat = 22
    ) -> NormalizedGlyph? {
        let profile = profile(for: character)
        var centerlines: [[CGPoint]] = []
        var nonEmptyStrokes: [Stroke] = []

        for stroke in strokes {
            guard !stroke.points.isEmpty else { continue }
            let mapped = StrokeGeometry.mapToFontCoordinates(
                stroke: stroke,
                trackpadSize: trackpadSize
            )
            let centerline = StrokeGeometry.prepareCenterline(mapped)
            guard !centerline.isEmpty else { continue }
            centerlines.append(centerline)
            nonEmptyStrokes.append(stroke)
        }
        guard !centerlines.isEmpty else { return nil }

        let initialBounds = bounds(of: centerlines)
        let initialWidth = max(0.001, initialBounds.width)
        let initialHeight = max(0.001, initialBounds.height)
        let scalar = character.unicodeScalars.count == 1
            ? character.unicodeScalars.first
            : nil
        let isCJKTarget = scalar.map { isCJK($0.value) } ?? false
        // CJK glyphs are not all forced into the same square: target size
        // follows the original written scale, and simpler glyphs (less total
        // stroke length relative to their extent) are enlarged less.
        var fitMaxDimensionOverride: CGFloat?
        if isCJKTarget {
            let rawExtent = max(initialWidth, initialHeight)
            let rawLength = centerlineLength(of: centerlines)
            let complexity = rawLength / max(1, rawExtent)
            let complexityFactor = min(1.06, max(0.88, 0.88 + 0.045 * complexity))
            var target = 880 * complexityFactor
            if rawExtent < 380 {
                target *= sqrt(max(0.01, rawExtent / 380))
            }
            fitMaxDimensionOverride = min(940, max(200, target))
        }
        let centerlineScale = centerlineScale(
            profile: profile,
            width: initialWidth,
            height: initialHeight,
            strokeRadius: strokeRadius,
            fitMaxDimensionOverride: fitMaxDimensionOverride
        )
        let scaledCenterlines = centerlines.map { centerline in
            centerline.map { point in
                CGPoint(
                    x: point.x * centerlineScale,
                    y: point.y * centerlineScale
                )
            }
        }

        let allStrokesAreDots = nonEmptyStrokes.allSatisfy { $0.points.count == 1 }
        let radius: CGFloat
        if allStrokesAreDots {
            switch profile.scalePolicy {
            case .fitHeight(let targetHeight):
                radius = max(strokeRadius, targetHeight / 2.3)
            case .fitMaxDimension(let targetDimension):
                radius = max(
                    strokeRadius,
                    (fitMaxDimensionOverride ?? targetDimension) / 2.3
                )
            }
        } else {
            radius = strokeRadius
        }

        var originalContours: [[CGPoint]] = []
        for centerline in scaledCenterlines {
            let contour = StrokeGeometry.outlineContour(
                centerline: centerline,
                radius: radius
            )
            if contour.count >= 3 {
                originalContours.append(contour)
            }
        }
        guard !originalContours.isEmpty else { return nil }

        // Miter joins can extend a few units beyond the nominal brush radius.
        // Apply a final fit correction so the measured ink box is exact.
        let unlimitedBounds = bounds(of: originalContours)
        let correction: CGFloat
        switch profile.scalePolicy {
        case .fitHeight(let targetHeight):
            correction = min(
                1,
                targetHeight / max(0.001, unlimitedBounds.height),
                profile.maxInkWidth / max(0.001, unlimitedBounds.width)
            )
        case .fitMaxDimension(let targetDimension):
            let resolvedTarget = fitMaxDimensionOverride ?? targetDimension
            correction = min(
                1,
                resolvedTarget / max(
                    0.001,
                    max(unlimitedBounds.width, unlimitedBounds.height)
                )
            )
        }
        let scaledContours = originalContours.map { contour in
            contour.map { point in
                CGPoint(
                    x: point.x * correction,
                    y: point.y * correction
                )
            }
        }
        let scaledBounds = bounds(of: scaledContours)
        let scaledCentroid = opticalCentroid(of: scaledContours)
        let bboxCenterX = (scaledBounds.minX + scaledBounds.maxX) / 2
        let centroidOffsetX = scaledCentroid.x - bboxCenterX

        let advance: CGFloat
        if let fixedAdvance = profile.fixedAdvance {
            advance = fixedAdvance
        } else {
            let opticalRoom = min(
                16,
                2 * profile.opticalXFactor * abs(centroidOffsetX)
            )
            let computed = ceil(
                scaledBounds.width + 2 * profile.sideBearing + opticalRoom
            )
            advance = min(
                1000,
                max(profile.minAdvance, computed)
            )
        }

        let centeredTranslationX = advance / 2 - bboxCenterX
        let desiredTranslationX: CGFloat
        if profile.usesOpticalXCenter {
            desiredTranslationX = advance / 2 - scaledCentroid.x
        } else {
            desiredTranslationX = centeredTranslationX
                - profile.opticalXFactor * centroidOffsetX
        }

        let minimumTranslationX = profile.sideBearing - scaledBounds.minX
        let maximumTranslationX = advance - profile.sideBearing - scaledBounds.maxX
        let translationX: CGFloat
        if minimumTranslationX <= maximumTranslationX {
            translationX = min(
                maximumTranslationX,
                max(minimumTranslationX, desiredTranslationX)
            )
        } else {
            translationX = centeredTranslationX
        }

        let translationY: CGFloat
        switch profile.verticalAnchor {
        case .bottom(let baseline):
            translationY = baseline - scaledBounds.minY
        case .top(let top):
            translationY = top - scaledBounds.maxY
        case .opticalCenter(let centerY):
            translationY = centerY - scaledCentroid.y
        }

        let translated = scaledContours.map { contour in
            contour.map { point in
                CGPoint(
                    x: point.x + translationX,
                    y: point.y + translationY
                )
            }
        }
        let finalBounds = bounds(of: translated)
        let finalCentroid = opticalCentroid(of: translated)

        return NormalizedGlyph(
            contours: translated,
            advanceWidth: UInt16(clamping: Int(advance.rounded())),
            bounds: CanvasRect(
                x: Double(finalBounds.minX),
                y: Double(finalBounds.minY),
                width: Double(finalBounds.width),
                height: Double(finalBounds.height)
            ),
            centroid: finalCentroid
        )
    }

    private static func centerlineLength(of centerlines: [[CGPoint]]) -> CGFloat {
        var total: CGFloat = 0
        for centerline in centerlines {
            guard centerline.count > 1 else { continue }
            for index in 1..<centerline.count {
                let previous = centerline[index - 1]
                let current = centerline[index]
                total += hypot(current.x - previous.x, current.y - previous.y)
            }
        }
        return total
    }

    private static func centerlineScale(
        profile: Profile,
        width: CGFloat,
        height: CGFloat,
        strokeRadius: CGFloat,
        fitMaxDimensionOverride: CGFloat?
    ) -> CGFloat {
        if width < 0.5, height < 0.5 {
            return 1
        }
        let brushAllowance = 2 * strokeRadius
        switch profile.scalePolicy {
        case .fitHeight(let targetHeight):
            let availableHeight = max(1, targetHeight - brushAllowance)
            let availableWidth = max(1, profile.maxInkWidth - brushAllowance)
            return min(
                availableHeight / max(1, height),
                availableWidth / max(1, width)
            )
        case .fitMaxDimension(let targetDimension):
            let resolvedTarget = fitMaxDimensionOverride ?? targetDimension
            let available = max(1, resolvedTarget - brushAllowance)
            return available / max(1, max(width, height))
        }
    }

    private static func profile(for character: String) -> Profile {
        guard let scalar = character.unicodeScalars.first,
              character.unicodeScalars.count == 1 else {
            return genericProfile
        }

        if isCJK(scalar.value) {
            return Profile(
                scalePolicy: .fitMaxDimension(880),
                verticalAnchor: .opticalCenter(500),
                maxInkWidth: 880,
                minAdvance: 200,
                fixedAdvance: nil,
                sideBearing: 28,
                opticalXFactor: 0.6,
                usesOpticalXCenter: true
            )
        }

        switch character {
        case "A"..."Z", "0"..."9":
            return Profile(
                scalePolicy: .fitHeight(640),
                verticalAnchor: .bottom(100),
                maxInkWidth: 760,
                minAdvance: 320,
                fixedAdvance: nil,
                sideBearing: 28,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "b", "d", "f", "h", "k", "l", "t":
            return Profile(
                scalePolicy: .fitHeight(700),
                verticalAnchor: .bottom(100),
                maxInkWidth: 740,
                minAdvance: 260,
                fixedAdvance: nil,
                sideBearing: 24,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "a", "c", "e", "m", "n", "o", "r", "s", "u", "v", "w", "x", "z":
            return Profile(
                scalePolicy: .fitHeight(470),
                verticalAnchor: .bottom(100),
                maxInkWidth: 720,
                minAdvance: 300,
                fixedAdvance: nil,
                sideBearing: 24,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "g", "p", "q", "y":
            return Profile(
                scalePolicy: .fitHeight(720),
                verticalAnchor: .top(570),
                maxInkWidth: 720,
                minAdvance: 320,
                fixedAdvance: nil,
                sideBearing: 24,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "i":
            return Profile(
                scalePolicy: .fitHeight(650),
                verticalAnchor: .bottom(100),
                maxInkWidth: 420,
                minAdvance: 200,
                fixedAdvance: nil,
                sideBearing: 20,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "j":
            return Profile(
                scalePolicy: .fitHeight(870),
                verticalAnchor: .top(780),
                maxInkWidth: 480,
                minAdvance: 220,
                fixedAdvance: nil,
                sideBearing: 20,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case ".":
            return punctuationProfile(
                dimension: 130,
                centerY: 175,
                advance: 240,
                sideBearing: 60
            )
        case ",":
            return punctuationProfile(
                dimension: 210,
                centerY: 180,
                advance: 240,
                sideBearing: 55
            )
        case "'":
            return punctuationProfile(
                dimension: 280,
                centerY: 650,
                advance: 260,
                sideBearing: 60
            )
        case "\"":
            return punctuationProfile(
                dimension: 300,
                centerY: 640,
                advance: 340,
                sideBearing: 60
            )
        case ":":
            return punctuationProfile(
                dimension: 430,
                centerY: 300,
                advance: 260,
                sideBearing: 60
            )
        case ";":
            return punctuationProfile(
                dimension: 500,
                centerY: 270,
                advance: 260,
                sideBearing: 55
            )
        case "!":
            return Profile(
                scalePolicy: .fitHeight(640),
                verticalAnchor: .bottom(100),
                maxInkWidth: 220,
                minAdvance: 240,
                fixedAdvance: nil,
                sideBearing: 32,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "?":
            return Profile(
                scalePolicy: .fitHeight(640),
                verticalAnchor: .bottom(100),
                maxInkWidth: 480,
                minAdvance: 420,
                fixedAdvance: nil,
                sideBearing: 28,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "(", ")":
            return Profile(
                scalePolicy: .fitHeight(700),
                verticalAnchor: .top(790),
                maxInkWidth: 260,
                minAdvance: 280,
                fixedAdvance: nil,
                sideBearing: 32,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "-":
            return punctuationProfile(
                dimension: 430,
                centerY: 400,
                advance: 440,
                sideBearing: 50
            )
        case "_":
            return punctuationProfile(
                dimension: 430,
                centerY: 50,
                advance: 480,
                sideBearing: 50
            )
        case "+", "=":
            return punctuationProfile(
                dimension: 480,
                centerY: 380,
                advance: 500,
                sideBearing: 45
            )
        case "/":
            return Profile(
                scalePolicy: .fitHeight(700),
                verticalAnchor: .top(790),
                maxInkWidth: 500,
                minAdvance: 440,
                fixedAdvance: nil,
                sideBearing: 28,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "、", "。", "，":
            return punctuationProfile(dimension: 190, centerY: 190, advance: 360, sideBearing: 40)
        case "：":
            return punctuationProfile(dimension: 300, centerY: 280, advance: 380, sideBearing: 50)
        case "；":
            return punctuationProfile(dimension: 350, centerY: 260, advance: 400, sideBearing: 50)
        case "！", "？":
            return punctuationProfile(dimension: 520, centerY: 360, advance: 480, sideBearing: 50)
        case "（", "）", "【", "】", "《", "》", "「", "」", "『", "』", "〈", "〉":
            return Profile(
                scalePolicy: .fitHeight(700),
                verticalAnchor: .top(790),
                maxInkWidth: 300,
                minAdvance: 300,
                fixedAdvance: nil,
                sideBearing: 32,
                opticalXFactor: 0.35,
                usesOpticalXCenter: false
            )
        case "—":
            return punctuationProfile(dimension: 500, centerY: 380, advance: 600, sideBearing: 40)
        case "…":
            return punctuationProfile(dimension: 300, centerY: 160, advance: 500, sideBearing: 40)
        case "·":
            return punctuationProfile(dimension: 140, centerY: 420, advance: 280, sideBearing: 40)
        case "～":
            return punctuationProfile(dimension: 420, centerY: 380, advance: 540, sideBearing: 40)
        default:
            if CharacterSet.punctuationCharacters.contains(scalar) {
                return punctuationProfile(dimension: 320, centerY: 300, advance: 420, sideBearing: 40)
            }
            return genericProfile
        }
    }

    private static func punctuationProfile(
        dimension: CGFloat,
        centerY: CGFloat,
        advance: CGFloat,
        sideBearing: CGFloat
    ) -> Profile {
        Profile(
            scalePolicy: .fitMaxDimension(dimension),
            verticalAnchor: .opticalCenter(centerY),
            maxInkWidth: dimension,
            minAdvance: advance,
            fixedAdvance: advance,
            sideBearing: sideBearing,
            opticalXFactor: 1,
            usesOpticalXCenter: true
        )
    }

    private static let genericProfile = Profile(
        scalePolicy: .fitMaxDimension(650),
        verticalAnchor: .opticalCenter(480),
        maxInkWidth: 700,
        minAdvance: 420,
        fixedAdvance: nil,
        sideBearing: 28,
        opticalXFactor: 0.35,
        usesOpticalXCenter: false
    )

    private static func opticalCentroid(of contours: [[CGPoint]]) -> CGPoint {
        var weightedX: CGFloat = 0
        var weightedY: CGFloat = 0
        var totalWeight: CGFloat = 0

        for contour in contours where contour.count >= 3 {
            var doubleArea: CGFloat = 0
            var numeratorX: CGFloat = 0
            var numeratorY: CGFloat = 0

            for index in contour.indices {
                let current = contour[index]
                let next = contour[(index + 1) % contour.count]
                let cross = current.x * next.y - next.x * current.y
                doubleArea += cross
                numeratorX += (current.x + next.x) * cross
                numeratorY += (current.y + next.y) * cross
            }

            let signedArea = doubleArea / 2
            guard abs(signedArea) > 0.01 else { continue }
            let centroidX = numeratorX / (6 * signedArea)
            let centroidY = numeratorY / (6 * signedArea)
            let weight = abs(signedArea)
            weightedX += centroidX * weight
            weightedY += centroidY * weight
            totalWeight += weight
        }

        guard totalWeight > 0.01 else {
            let bounds = bounds(of: contours)
            return CGPoint(
                x: (bounds.minX + bounds.maxX) / 2,
                y: (bounds.minY + bounds.maxY) / 2
            )
        }
        return CGPoint(
            x: weightedX / totalWeight,
            y: weightedY / totalWeight
        )
    }

    private static func bounds(of contours: [[CGPoint]]) -> CGRect {
        let points = contours.flatMap { $0 }
        guard let first = points.first else { return .zero }
        var minX = first.x
        var maxX = first.x
        var minY = first.y
        var maxY = first.y
        for point in points.dropFirst() {
            minX = min(minX, point.x)
            maxX = max(maxX, point.x)
            minY = min(minY, point.y)
            maxY = max(maxY, point.y)
        }
        return CGRect(
            x: minX,
            y: minY,
            width: maxX - minX,
            height: maxY - minY
        )
    }

    private static func isCJK(_ codepoint: UInt32) -> Bool {
        (0x3400...0x4DBF).contains(codepoint)
            || (0x4E00...0x9FFF).contains(codepoint)
            || (0xF900...0xFAFF).contains(codepoint)
    }
}
