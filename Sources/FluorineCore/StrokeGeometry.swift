import CoreGraphics
import Foundation

public enum StrokeGeometry {
    public static let fontAscender: CGFloat = 900
    public static let fontDescender: CGFloat = -150
    public static let emUnits: CGFloat = 1000

    public static func mapToFontCoordinates(
        stroke: Stroke,
        trackpadSize: TrackpadSize
    ) -> [CGPoint] {
        let guide = WritingGuide.square(for: trackpadSize)
        return stroke.points.map { point in
            let u = (point.x - guide.x) / guide.width
            let v = (point.y - guide.y) / guide.height
            return CGPoint(
                x: 120 + u * 640,
                y: 100 + v * 760
            )
        }
    }

    public static func prepareCenterline(
        _ input: [CGPoint],
        smoothingPasses: Int = 2,
        simplificationTolerance: CGFloat = 4,
        resamplingSpacing: CGFloat = 8
    ) -> [CGPoint] {
        var points = removeNearDuplicates(input, threshold: 1.5)
        guard points.count > 1 else { return points }

        points = resample(points, spacing: max(2, resamplingSpacing))
        guard points.count > 2 else { return points }

        for _ in 0..<smoothingPasses {
            points = movingAverage(points)
            points = removeNearDuplicates(points, threshold: 1.5)
        }

        let simplified = simplifyRDP(
            points,
            tolerance: simplificationTolerance
        )
        return simplified.isEmpty ? points : simplified
    }

    private static func resample(
        _ points: [CGPoint],
        spacing: CGFloat
    ) -> [CGPoint] {
        guard points.count > 1 else { return points }
        var output: [CGPoint] = [points[0]]

        for index in 0..<(points.count - 1) {
            let start = points[index]
            let end = points[index + 1]
            let dx = end.x - start.x
            let dy = end.y - start.y
            let length = hypot(dx, dy)
            guard length > 0.001 else { continue }
            let steps = max(1, Int(ceil(length / spacing)))
            for step in 1...steps {
                let progress = CGFloat(step) / CGFloat(steps)
                output.append(
                    CGPoint(
                        x: start.x + dx * progress,
                        y: start.y + dy * progress
                    )
                )
            }
        }
        return output
    }

    /// Expands a centerline into a clockwise, closed TrueType-friendly ribbon.
    public static func outlineContour(
        centerline input: [CGPoint],
        radius: CGFloat = 38,
        capSegments: Int = 8
    ) -> [CGPoint] {
        let points = removeNearDuplicates(input, threshold: 0.5)
        guard let first = points.first else { return [] }

        if points.count == 1 {
            return circleContour(center: first, radius: radius * 1.15, segments: 12)
        }

        let segmentNormals = (0..<(points.count - 1)).map { index -> CGPoint in
            let vector = subtract(points[index + 1], points[index])
            let length = max(0.0001, hypot(vector.x, vector.y))
            let tangent = CGPoint(x: vector.x / length, y: vector.y / length)
            return CGPoint(x: -tangent.y, y: tangent.x)
        }

        let left = offsetBoundary(
            points: points,
            normals: segmentNormals,
            radius: radius,
            side: 1
        )
        let right = offsetBoundary(
            points: points,
            normals: segmentNormals,
            radius: radius,
            side: -1
        )

        var contour: [CGPoint] = []
        contour.append(contentsOf: left)

        let endNormal = segmentNormals[segmentNormals.count - 1]
        appendArc(
            to: &contour,
            center: points[points.count - 1],
            startVector: endNormal,
            radius: radius,
            clockwise: true,
            includeStart: false,
            includeEnd: true,
            segments: capSegments
        )

        if right.count >= 2 {
            for index in stride(from: right.count - 2, through: 0, by: -1) {
                contour.append(right[index])
            }
        }

        let startNormal = segmentNormals[0]
        appendArc(
            to: &contour,
            center: points[0],
            startVector: CGPoint(x: -startNormal.x, y: -startNormal.y),
            radius: radius,
            clockwise: true,
            includeStart: false,
            includeEnd: false,
            segments: capSegments
        )

        contour = removeNearDuplicates(contour, threshold: 0.2)
        if signedArea(contour) > 0 {
            contour.reverse()
        }
        return contour
    }

    public static func signedArea(_ polygon: [CGPoint]) -> CGFloat {
        guard polygon.count > 2 else { return 0 }
        var area: CGFloat = 0
        for index in polygon.indices {
            let a = polygon[index]
            let b = polygon[(index + 1) % polygon.count]
            area += a.x * b.y - b.x * a.y
        }
        return area / 2
    }

    private static func offsetBoundary(
        points: [CGPoint],
        normals: [CGPoint],
        radius: CGFloat,
        side: CGFloat
    ) -> [CGPoint] {
        points.indices.map { index in
            let normal: CGPoint
            let scale: CGFloat

            if index == 0 {
                normal = normals[0]
                scale = radius
            } else if index == points.count - 1 {
                normal = normals[normals.count - 1]
                scale = radius
            } else {
                let previous = normals[index - 1]
                let next = normals[index]
                let sum = CGPoint(x: previous.x + next.x, y: previous.y + next.y)
                let sumLength = hypot(sum.x, sum.y)

                if sumLength < 0.01 {
                    normal = next
                    scale = radius
                } else {
                    normal = CGPoint(x: sum.x / sumLength, y: sum.y / sumLength)
                    let projection = normal.x * previous.x + normal.y * previous.y
                    scale = min(radius * 2, radius / max(0.25, projection))
                }
            }

            return CGPoint(
                x: points[index].x + normal.x * scale * side,
                y: points[index].y + normal.y * scale * side
            )
        }
    }

    private static func appendArc(
        to output: inout [CGPoint],
        center: CGPoint,
        startVector: CGPoint,
        radius: CGFloat,
        clockwise: Bool,
        includeStart: Bool,
        includeEnd: Bool,
        segments: Int
    ) {
        let safeSegments = max(2, segments)
        let startAngle = atan2(startVector.y, startVector.x)
        let direction: CGFloat = clockwise ? -1 : 1

        var indexes = Array(0...safeSegments)
        if !includeStart {
            indexes.removeFirst()
        }
        if !includeEnd, let last = indexes.last {
            indexes.removeAll { $0 == last }
        }

        for step in indexes {
            let progress = CGFloat(step) / CGFloat(safeSegments)
            let angle = startAngle + direction * .pi * progress
            output.append(
                CGPoint(
                    x: center.x + cos(angle) * radius,
                    y: center.y + sin(angle) * radius
                )
            )
        }
    }

    private static func circleContour(
        center: CGPoint,
        radius: CGFloat,
        segments: Int
    ) -> [CGPoint] {
        (0..<segments).map { index in
            let angle = -2 * .pi * CGFloat(index) / CGFloat(segments)
            return CGPoint(
                x: center.x + cos(angle) * radius,
                y: center.y + sin(angle) * radius
            )
        }
    }

    private static func movingAverage(_ points: [CGPoint]) -> [CGPoint] {
        guard points.count >= 3 else { return points }
        var result = points
        for index in 1..<(points.count - 1) {
            result[index] = CGPoint(
                x: (points[index - 1].x + 2 * points[index].x + points[index + 1].x) / 4,
                y: (points[index - 1].y + 2 * points[index].y + points[index + 1].y) / 4
            )
        }
        return result
    }

    private static func removeNearDuplicates(
        _ points: [CGPoint],
        threshold: CGFloat
    ) -> [CGPoint] {
        var result: [CGPoint] = []
        let squaredThreshold = threshold * threshold
        for point in points {
            guard let last = result.last else {
                result.append(point)
                continue
            }
            let dx = point.x - last.x
            let dy = point.y - last.y
            if dx * dx + dy * dy >= squaredThreshold {
                result.append(point)
            }
        }
        return result
    }

    private static func simplifyRDP(
        _ points: [CGPoint],
        tolerance: CGFloat
    ) -> [CGPoint] {
        guard points.count > 2 else { return points }

        var keep = Array(repeating: false, count: points.count)
        keep[0] = true
        keep[points.count - 1] = true

        var ranges: [(Int, Int)] = [(0, points.count - 1)]
        while let (start, end) = ranges.popLast() {
            guard end > start + 1 else { continue }
            var maxDistance: CGFloat = 0
            var farthest = start
            for index in (start + 1)..<end {
                let distance = perpendicularDistance(
                    point: points[index],
                    lineStart: points[start],
                    lineEnd: points[end]
                )
                if distance > maxDistance {
                    maxDistance = distance
                    farthest = index
                }
            }
            if maxDistance > tolerance {
                keep[farthest] = true
                ranges.append((start, farthest))
                ranges.append((farthest, end))
            }
        }

        return points.indices.compactMap { keep[$0] ? points[$0] : nil }
    }

    private static func perpendicularDistance(
        point: CGPoint,
        lineStart: CGPoint,
        lineEnd: CGPoint
    ) -> CGFloat {
        let dx = lineEnd.x - lineStart.x
        let dy = lineEnd.y - lineStart.y
        let lengthSquared = dx * dx + dy * dy
        if lengthSquared < 0.0001 {
            return hypot(point.x - lineStart.x, point.y - lineStart.y)
        }
        let cross = abs(dy * point.x - dx * point.y + lineEnd.x * lineStart.y - lineEnd.y * lineStart.x)
        return cross / sqrt(lengthSquared)
    }

    private static func subtract(_ lhs: CGPoint, _ rhs: CGPoint) -> CGPoint {
        CGPoint(x: lhs.x - rhs.x, y: lhs.y - rhs.y)
    }
}
