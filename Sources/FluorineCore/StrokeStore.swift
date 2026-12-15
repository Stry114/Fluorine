import Foundation

public final class StrokeStore {
    public private(set) var document: CaptureDocument
    public let fileURL: URL

    private let encoder: JSONEncoder
    private let decoder: JSONDecoder

    public init(fileURL: URL) throws {
        self.fileURL = fileURL
        encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .millisecondsSince1970
        decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970

        if FileManager.default.fileExists(atPath: fileURL.path) {
            let data = try Data(contentsOf: fileURL)
            document = try decoder.decode(CaptureDocument.self, from: data)
        } else {
            document = CaptureDocument()
        }
    }

    public static func defaultFileURL() throws -> URL {
        let base = try applicationSupportDirectory()
        return base.appendingPathComponent("strokes.json", isDirectory: false)
    }

    public static func defaultExportDirectory() throws -> URL {
        let base = try applicationSupportDirectory()
        return base.appendingPathComponent("Exports", isDirectory: true)
    }

    public func record(for character: String) -> GlyphRecord? {
        document.glyphs[character]
    }

    public func save(
        character: String,
        strokes: [Stroke],
        trackpadSize: TrackpadSize,
        at date: Date = Date()
    ) throws {
        document.glyphs[character] = GlyphRecord(
            character: character,
            strokes: strokes,
            trackpadSize: trackpadSize,
            updatedAt: date
        )
        try persist()
    }

    public func remove(character: String) throws {
        document.glyphs.removeValue(forKey: character)
        try persist()
    }

    public func persist() throws {
        let directory = fileURL.deletingLastPathComponent()
        try FileManager.default.createDirectory(
            at: directory,
            withIntermediateDirectories: true
        )
        let data = try encoder.encode(document)
        try data.write(to: fileURL, options: .atomic)
    }

    private static func applicationSupportDirectory() throws -> URL {
        if let override = ProcessInfo.processInfo.environment["FLUORINE_DATA_DIR"],
           !override.isEmpty {
            return URL(fileURLWithPath: override, isDirectory: true)
        }
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory,
            in: .userDomainMask,
            appropriateFor: nil,
            create: true
        )
        return base.appendingPathComponent("Fluorine", isDirectory: true)
    }
}
