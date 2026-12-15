import CoreGraphics
import CoreText
import Foundation

public struct ImportedGlyph: Equatable {
    public let character: String
    public let contours: [[CGPoint]]
    public let advanceWidth: UInt16

    public init(
        character: String,
        contours: [[CGPoint]],
        advanceWidth: UInt16
    ) {
        self.character = character
        self.contours = contours
        self.advanceWidth = advanceWidth
    }
}

public enum ImportedFontError: Error, LocalizedError {
    case unreadableFile
    case unsupportedFont

    public var errorDescription: String? {
        switch self {
        case .unreadableFile:
            return "无法读取字体文件。"
        case .unsupportedFont:
            return "CoreText 无法识别该字体文件。"
        }
    }
}

public final class ImportedFont {
    public let fileURL: URL
    public let data: Data
    public let familyName: String
    public let postScriptName: String
    public let unitsPerEm: CGFloat
    public let ascender: CGFloat
    public let descender: CGFloat

    private let descriptor: CTFontDescriptor
    private let unitFont: CTFont
    private var glyphCache: [String: ImportedGlyph] = [:]
    private var missingCharacters = Set<String>()
    private var supportedBMPCharactersCache: [String]?

    public init(fileURL: URL) throws {
        let data: Data
        do {
            data = try Data(contentsOf: fileURL)
        } catch {
            throw ImportedFontError.unreadableFile
        }

        guard let descriptors = CTFontManagerCreateFontDescriptorsFromData(data as CFData)
            as? [CTFontDescriptor],
            let descriptor = descriptors.first else {
            throw ImportedFontError.unsupportedFont
        }

        let probeFont = CTFontCreateWithFontDescriptor(descriptor, 12, nil)
        let em = max(CGFloat(16), CGFloat(CTFontGetUnitsPerEm(probeFont)))
        let unitFont = CTFontCreateWithFontDescriptor(descriptor, em, nil)

        self.fileURL = fileURL
        self.data = data
        self.descriptor = descriptor
        self.unitFont = unitFont
        self.unitsPerEm = em
        self.ascender = CTFontGetAscent(unitFont)
        self.descender = CTFontGetDescent(unitFont)
        self.familyName = (CTFontCopyFamilyName(unitFont) as String?) ?? fileURL.lastPathComponent
        self.postScriptName = (CTFontCopyPostScriptName(unitFont) as String?) ?? "ImportedFont"
    }

    public func font(size: CGFloat) -> CTFont {
        CTFontCreateWithFontDescriptor(descriptor, size, nil)
    }

    public func hasGlyph(for character: String) -> Bool {
        glyph(for: character) != nil
    }

    public func glyph(for character: String) -> ImportedGlyph? {
        if let cached = glyphCache[character] {
            return cached
        }
        if missingCharacters.contains(character) {
            return nil
        }
        guard character.unicodeScalars.count == 1,
              let scalar = character.unicodeScalars.first,
              scalar.value <= 0xFFFF,
              scalar.value != 0xFFFF else {
            missingCharacters.insert(character)
            return nil
        }

        let utf16 = Array(character.utf16)
        var glyphs = [CGGlyph](repeating: 0, count: utf16.count)
        let mapped = utf16.withUnsafeBufferPointer { characterBuffer in
            glyphs.withUnsafeMutableBufferPointer { glyphBuffer in
                CTFontGetGlyphsForCharacters(
                    unitFont,
                    characterBuffer.baseAddress!,
                    glyphBuffer.baseAddress!,
                    utf16.count
                )
            }
        }
        guard mapped, let glyphID = glyphs.first, glyphID != 0 else {
            missingCharacters.insert(character)
            return nil
        }

        var advance = CGSize.zero
        glyphs.withUnsafeBufferPointer { glyphBuffer in
            _ = CTFontGetAdvancesForGlyphs(
                unitFont,
                .horizontal,
                glyphBuffer.baseAddress!,
                &advance,
                1
            )
        }

        let scale = 1000 / unitsPerEm
        var contours: [[CGPoint]] = []
        if let path = CTFontCreatePathForGlyph(unitFont, glyphID, nil) {
            contours = flattenedContours(from: path, scale: scale)
            contours = normalizedContourDirections(contours)
        }

        let scaledAdvance = max(0, min(1000, Int((advance.width * scale).rounded())))
        let glyph = ImportedGlyph(
            character: character,
            contours: contours,
            advanceWidth: UInt16(scaledAdvance)
        )
        glyphCache[character] = glyph
        return glyph
    }

    public func supportedBMPCharacters() -> [String] {
        if let supportedBMPCharactersCache {
            return supportedBMPCharactersCache
        }

        var result: [String] = []
        result.reserveCapacity(256)
        let chunkSize = 512
        var scalarValue = 0x20

        while scalarValue <= 0xFFFE {
            let upper = min(0xFFFE, scalarValue + chunkSize - 1)
            let count = upper - scalarValue + 1
            var characters = [UniChar](repeating: 0, count: count)
            var glyphs = [CGGlyph](repeating: 0, count: count)
            for offset in 0..<count {
                characters[offset] = UniChar(scalarValue + offset)
            }
            characters.withUnsafeBufferPointer { characterBuffer in
                glyphs.withUnsafeMutableBufferPointer { glyphBuffer in
                    _ = CTFontGetGlyphsForCharacters(
                        unitFont,
                        characterBuffer.baseAddress!,
                        glyphBuffer.baseAddress!,
                        count
                    )
                }
            }
            for offset in 0..<count where glyphs[offset] != 0 {
                let value = scalarValue + offset
                if let scalar = UnicodeScalar(value),
                   !CharacterSet.whitespacesAndNewlines.contains(scalar) {
                    result.append(String(scalar))
                }
            }
            scalarValue = upper + 1
        }

        supportedBMPCharactersCache = result
        return result
    }

    private func flattenedContours(
        from path: CGPath,
        scale: CGFloat
    ) -> [[CGPoint]] {
        var contours: [[CGPoint]] = []
        var current: [CGPoint] = []
        var currentPoint = CGPoint.zero

        func scaled(_ point: CGPoint) -> CGPoint {
            CGPoint(x: point.x * scale, y: point.y * scale)
        }

        path.applyWithBlock { elementPointer in
            let element = elementPointer.pointee
            switch element.type {
            case .moveToPoint:
                if current.count >= 3 {
                    contours.append(current)
                }
                currentPoint = element.points[0]
                current = [scaled(currentPoint)]

            case .addLineToPoint:
                currentPoint = element.points[0]
                current.append(scaled(currentPoint))

            case .addQuadCurveToPoint:
                let control = element.points[0]
                let end = element.points[1]
                flattenQuadratic(
                    start: currentPoint,
                    control: control,
                    end: end,
                    tolerance: 0.7 / max(0.0001, scale),
                    depth: 0,
                    output: &current
                )
                currentPoint = end

            case .addCurveToPoint:
                let control1 = element.points[0]
                let control2 = element.points[1]
                let end = element.points[2]
                flattenCubic(
                    start: currentPoint,
                    control1: control1,
                    control2: control2,
                    end: end,
                    tolerance: 0.7 / max(0.0001, scale),
                    depth: 0,
                    output: &current
                )
                currentPoint = end

            case .closeSubpath:
                if current.count >= 3 {
                    contours.append(current)
                    current = []
                }

            @unknown default:
                break
            }
        }

        if current.count >= 3 {
            contours.append(current)
        }
        return contours
    }

    private func flattenQuadratic(
        start: CGPoint,
        control: CGPoint,
        end: CGPoint,
        tolerance: CGFloat,
        depth: Int,
        output: inout [CGPoint]
    ) {
        let chordMid = CGPoint(
            x: (start.x + end.x) / 2,
            y: (start.y + end.y) / 2
        )
        if depth >= 10 || distance(control, chordMid) <= tolerance {
            output.append(
                CGPoint(x: end.x * (1000 / unitsPerEm), y: end.y * (1000 / unitsPerEm))
            )
            return
        }

        let midpoint = CGPoint(
            x: (control.x + end.x) / 2,
            y: (control.y + end.y) / 2
        )
        let q0 = CGPoint(
            x: (start.x + control.x) / 2,
            y: (start.y + control.y) / 2
        )
        let split = CGPoint(
            x: (q0.x + midpoint.x) / 2,
            y: (q0.y + midpoint.y) / 2
        )
        flattenQuadratic(
            start: start,
            control: q0,
            end: split,
            tolerance: tolerance,
            depth: depth + 1,
            output: &output
        )
        flattenQuadratic(
            start: split,
            control: midpoint,
            end: end,
            tolerance: tolerance,
            depth: depth + 1,
            output: &output
        )
    }

    private func flattenCubic(
        start: CGPoint,
        control1: CGPoint,
        control2: CGPoint,
        end: CGPoint,
        tolerance: CGFloat,
        depth: Int,
        output: inout [CGPoint]
    ) {
        let chord = distance(start, end)
        let controlDistance = distance(control1, start)
            + distance(control2, control1)
            + distance(end, control2)
        if depth >= 10 || controlDistance - chord <= tolerance {
            output.append(
                CGPoint(x: end.x * (1000 / unitsPerEm), y: end.y * (1000 / unitsPerEm))
            )
            return
        }

        let p01 = midpoint(start, control1)
        let p12 = midpoint(control1, control2)
        let p23 = midpoint(control2, end)
        let p012 = midpoint(p01, p12)
        let p123 = midpoint(p12, p23)
        let split = midpoint(p012, p123)

        flattenCubic(
            start: start,
            control1: p01,
            control2: p012,
            end: split,
            tolerance: tolerance,
            depth: depth + 1,
            output: &output
        )
        flattenCubic(
            start: split,
            control1: p123,
            control2: p23,
            end: end,
            tolerance: tolerance,
            depth: depth + 1,
            output: &output
        )
    }

    private func normalizedContourDirections(_ contours: [[CGPoint]]) -> [[CGPoint]] {
        guard !contours.isEmpty else { return contours }
        let areas = contours.map(signedArea)
        guard let outerIndex = areas.indices.max(by: {
            abs(areas[$0]) < abs(areas[$1])
        }) else {
            return contours
        }
        if areas[outerIndex] > 0 {
            return contours.map { Array($0.reversed()) }
        }
        return contours
    }

    private func signedArea(_ polygon: [CGPoint]) -> CGFloat {
        guard polygon.count >= 3 else { return 0 }
        var sum: CGFloat = 0
        for index in polygon.indices {
            let current = polygon[index]
            let next = polygon[(index + 1) % polygon.count]
            sum += current.x * next.y - next.x * current.y
        }
        return sum / 2
    }

    private func midpoint(_ lhs: CGPoint, _ rhs: CGPoint) -> CGPoint {
        CGPoint(x: (lhs.x + rhs.x) / 2, y: (lhs.y + rhs.y) / 2)
    }

    private func distance(_ lhs: CGPoint, _ rhs: CGPoint) -> CGFloat {
        hypot(lhs.x - rhs.x, lhs.y - rhs.y)
    }
}
