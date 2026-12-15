import Foundation

public struct TrackpadSize: Codable, Equatable, Sendable {
    public var width: Double
    public var height: Double

    public init(width: Double, height: Double) {
        self.width = width
        self.height = height
    }

    public static let fallback = TrackpadSize(width: 640, height: 390)
}

public struct TrackpadPoint: Codable, Equatable, Sendable {
    public var x: Double
    public var y: Double
    public var time: Double

    public init(x: Double, y: Double, time: Double) {
        self.x = x
        self.y = y
        self.time = time
    }
}

public struct Stroke: Codable, Equatable, Sendable {
    public var points: [TrackpadPoint]

    public init(points: [TrackpadPoint] = []) {
        self.points = points
    }
}

public struct GlyphRecord: Codable, Equatable, Sendable {
    public var character: String
    public var strokes: [Stroke]
    public var trackpadSize: TrackpadSize
    public var updatedAt: Date

    public init(
        character: String,
        strokes: [Stroke],
        trackpadSize: TrackpadSize,
        updatedAt: Date = Date()
    ) {
        self.character = character
        self.strokes = strokes
        self.trackpadSize = trackpadSize
        self.updatedAt = updatedAt
    }
}

public struct CaptureDocument: Codable, Equatable, Sendable {
    public var version: Int
    public var glyphs: [String: GlyphRecord]

    public init(version: Int = 1, glyphs: [String: GlyphRecord] = [:]) {
        self.version = version
        self.glyphs = glyphs
    }
}

public struct CanvasRect: Codable, Equatable, Sendable {
    public var x: Double
    public var y: Double
    public var width: Double
    public var height: Double

    public var maxX: Double { x + width }
    public var maxY: Double { y + height }

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

public enum WritingGuide {
    /// A physically square writing guide in normalized trackpad coordinates.
    public static func square(for trackpadSize: TrackpadSize) -> CanvasRect {
        let height = 0.72
        let aspect = max(0.2, trackpadSize.width / max(1, trackpadSize.height))
        let width = height / aspect
        return CanvasRect(
            x: 0.5 - width / 2,
            y: 0.5 - height / 2,
            width: width,
            height: height
        )
    }
}

public enum GlyphCatalog {
    public static let defaultCharacters: [String] = {
        let upper = (65...90).compactMap { UnicodeScalar($0).map(String.init) }
        let lower = (97...122).compactMap { UnicodeScalar($0).map(String.init) }
        let digits = (48...57).compactMap { UnicodeScalar($0).map(String.init) }
        return upper + lower + digits + [
            ".", ",", "!", "?", "'", "\"", "-", "+", "=", "&",
            "@", "#", ":", ";", "(", ")", "/", "_"
        ]
    }()
}
