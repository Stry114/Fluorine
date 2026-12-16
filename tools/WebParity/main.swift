import CoreGraphics
import Foundation

struct Input: Decodable {
    struct Case: Decodable {
        let name: String
        let character: String
        let strokes: [Stroke]
        let strokeRadius: Double?
    }
    struct FontGlyph: Decodable {
        let character: String
        let strokes: [Stroke]
    }
    struct FontInput: Decodable {
        let familyName: String
        let cjkFamily: String?
        let now: Double
        let glyphs: [FontGlyph]
    }
    let trackpadSize: TrackpadSize
    let cases: [Case]
    let font: FontInput
}

struct CaseOut: Encodable {
    struct Bounds: Encodable { let x: Double; let y: Double; let width: Double; let height: Double }
    struct Point: Encodable { let x: Double; let y: Double }
    let name: String
    let character: String
    let advanceWidth: Int
    let bounds: Bounds
    let centroid: Point
    let contours: [[[Double]]]
}

struct FontOut: Encodable {
    let familyName: String
    let postScriptName: String
    let glyphCount: Int
    let byteCount: Int
    let base64: String
}

struct Output: Encodable {
    let cases: [CaseOut]
    let font: FontOut
}

let arguments = CommandLine.arguments
guard arguments.count == 4 else {
    fputs("usage: parity <input.json> <expected.json> <expected.ttf>\n", stderr)
    exit(2)
}

let input = try JSONDecoder().decode(Input.self, from: Data(contentsOf: URL(fileURLWithPath: arguments[1])))

var cases: [CaseOut] = []
for item in input.cases {
    let radius = item.strokeRadius.map { CGFloat($0) } ?? 22
    let normalized = GlyphMetricsNormalizer.normalize(
        character: item.character,
        strokes: item.strokes,
        trackpadSize: input.trackpadSize,
        strokeRadius: radius
    )
    guard let glyph = normalized else {
        fputs("normalization failed for \(item.name)\n", stderr)
        exit(1)
    }
    cases.append(
        CaseOut(
            name: item.name,
            character: item.character,
            advanceWidth: Int(glyph.advanceWidth),
            bounds: CaseOut.Bounds(
                x: Double(glyph.bounds.x),
                y: Double(glyph.bounds.y),
                width: Double(glyph.bounds.width),
                height: Double(glyph.bounds.height)
            ),
            centroid: CaseOut.Point(
                x: Double(glyph.centroid.x),
                y: Double(glyph.centroid.y)
            ),
            contours: glyph.contours.map { contour in
                contour.map { [Double($0.x), Double($0.y)] }
            }
        )
    )
}

var documentGlyphs: [String: GlyphRecord] = [:]
for glyph in input.font.glyphs {
    documentGlyphs[glyph.character] = GlyphRecord(
        character: glyph.character,
        strokes: glyph.strokes,
        trackpadSize: input.trackpadSize
    )
}
let document = CaptureDocument(glyphs: documentGlyphs)
let font = try TrueTypeFontBuilder.makeFontData(
    document: document,
    familyName: input.font.familyName,
    cjkFamily: input.font.cjkFamily,
    now: Date(timeIntervalSince1970: input.font.now)
)
try font.data.write(to: URL(fileURLWithPath: arguments[3]))

let output = Output(
    cases: cases,
    font: FontOut(
        familyName: font.familyName,
        postScriptName: font.postScriptName,
        glyphCount: font.glyphCount,
        byteCount: font.data.count,
        base64: font.data.base64EncodedString()
    )
)

let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
try encoder.encode(output).write(to: URL(fileURLWithPath: arguments[2]))
print("wrote \(arguments[2]) and \(arguments[3])")
