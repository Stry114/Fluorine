import CoreGraphics
import Foundation

public struct FontBuildResult: Equatable, Sendable {
    public let fileURL: URL
    public let familyName: String
    public let postScriptName: String
    public let glyphCount: Int
    public let byteCount: Int

    public init(
        fileURL: URL,
        familyName: String,
        postScriptName: String,
        glyphCount: Int,
        byteCount: Int
    ) {
        self.fileURL = fileURL
        self.familyName = familyName
        self.postScriptName = postScriptName
        self.glyphCount = glyphCount
        self.byteCount = byteCount
    }
}

public struct FontDataResult {
    public let data: Data
    public let familyName: String
    public let postScriptName: String
    public let glyphCount: Int

    public init(
        data: Data,
        familyName: String,
        postScriptName: String,
        glyphCount: Int
    ) {
        self.data = data
        self.familyName = familyName
        self.postScriptName = postScriptName
        self.glyphCount = glyphCount
    }
}

public enum FontBuildError: Error, LocalizedError {
    case noWritableGlyphs
    case glyphDataTooLarge

    public var errorDescription: String? {
        switch self {
        case .noWritableGlyphs:
            return "还没有可以导出的字符。至少写完一个字再导出。"
        case .glyphDataTooLarge:
            return "字形轮廓过大，无法写入 TrueType 字体。"
        }
    }
}

public enum TrueTypeFontBuilder {
    private struct IntPoint {
        var x: Int16
        var y: Int16
    }

    private struct BuiltGlyph {
        var codepoint: UInt32?
        var contours: [[IntPoint]]
        var advanceWidth: UInt16
        var data: Data
        var bounds: Bounds
    }

    private struct Bounds {
        var minX: Int16
        var minY: Int16
        var maxX: Int16
        var maxY: Int16
        var width: Int16 { maxX - minX }
        var isEmpty: Bool { minX == 0 && minY == 0 && maxX == 0 && maxY == 0 }
    }

    private struct PreparedTable {
        let tag: String
        let data: Data
        var offset: Int = 0
        var checksum: UInt32 = 0
    }

    public static func build(
        document: CaptureDocument,
        outputDirectory: URL,
        importedGlyphs: [String: ImportedGlyph] = [:],
        normalizedGlyphs: [String: NormalizedGlyph] = [:],
        familyName: String? = nil,
        now: Date = Date()
    ) throws -> FontBuildResult {
        let result = try makeFontData(
            document: document,
            importedGlyphs: importedGlyphs,
            normalizedGlyphs: normalizedGlyphs,
            familyName: familyName,
            now: now
        )

        try FileManager.default.createDirectory(
            at: outputDirectory,
            withIntermediateDirectories: true
        )
        let fileURL = outputDirectory
            .appendingPathComponent("\(result.postScriptName).ttf", isDirectory: false)
        try result.data.write(to: fileURL, options: .atomic)

        return FontBuildResult(
            fileURL: fileURL,
            familyName: result.familyName,
            postScriptName: result.postScriptName,
            glyphCount: result.glyphCount,
            byteCount: result.data.count
        )
    }

    public static func makeFontData(
        document: CaptureDocument,
        importedGlyphs: [String: ImportedGlyph] = [:],
        normalizedGlyphs: [String: NormalizedGlyph] = [:],
        familyName: String? = nil,
        cjkFamily: String? = nil,
        now: Date = Date()
    ) throws -> FontDataResult {
        let records = document.glyphs.values
            .filter { !$0.strokes.isEmpty }
            .sorted { lhs, rhs in
                (lhs.character.unicodeScalars.first?.value ?? UInt32.max)
                    < (rhs.character.unicodeScalars.first?.value ?? UInt32.max)
            }

        var glyphs: [BuiltGlyph] = []
        glyphs.append(buildNotDefGlyph())

        var recordedCharacters = Set<String>()
        for record in records {
            guard let scalar = record.character.unicodeScalars.first,
                  record.character.unicodeScalars.count == 1,
                  scalar.value <= 0xFFFF,
                  scalar.value != 0xFFFF else {
                continue
            }
            recordedCharacters.insert(record.character)
            let glyph = buildGlyph(
                record: record,
                codepoint: scalar.value,
                normalized: normalizedGlyphs[record.character]
            )
            glyphs.append(glyph)
        }

        let importedRecords = importedGlyphs.sorted { lhs, rhs in
            (lhs.key.unicodeScalars.first?.value ?? UInt32.max)
                < (rhs.key.unicodeScalars.first?.value ?? UInt32.max)
        }
        for (character, importedGlyph) in importedRecords {
            guard !recordedCharacters.contains(character),
                  let scalar = character.unicodeScalars.first,
                  character.unicodeScalars.count == 1,
                  scalar.value <= 0xFFFF,
                  scalar.value != 0xFFFF else {
                continue
            }
            glyphs.append(
                buildImportedGlyph(importedGlyph, codepoint: scalar.value)
            )
        }

        if !glyphs.contains(where: { $0.codepoint == 0x20 }) {
            glyphs.append(buildSpaceGlyph())
        }

        guard glyphs.count > 2 else {
            throw FontBuildError.noWritableGlyphs
        }
        glyphs = [glyphs[0]] + glyphs.dropFirst().sorted {
            ($0.codepoint ?? UInt32.max) < ($1.codepoint ?? UInt32.max)
        }

        let resolvedFamily = sanitizedFamilyName(familyName ?? defaultFamilyName(for: now))
        let postScriptName = sanitizedPostScriptName(resolvedFamily)
        let timestamp = Int64(now.timeIntervalSince1970) + 2_082_844_800

        let build = try buildGlyphTable(glyphs: glyphs)
        glyphs = build.glyphs

        let globalBounds = globalBounds(of: glyphs)
        let maxPoints = glyphs.map { $0.contours.reduce(0) { $0 + $1.count } }.max() ?? 0
        let maxContours = glyphs.map(\.contours.count).max() ?? 0
        let maxAdvance = glyphs.map(\.advanceWidth).max() ?? 0

        let leftSideBearings = glyphs.map { $0.bounds.isEmpty ? Int16(0) : $0.bounds.minX }
        let rightSideBearings = glyphs.enumerated().map { index, glyph -> Int16 in
            if glyph.bounds.isEmpty {
                return Int16(clamping: Int(glyph.advanceWidth))
            }
            return Int16(clamping: Int(glyph.advanceWidth) - Int(glyph.bounds.maxX))
        }
        let xMaxExtents = glyphs.enumerated().map { index, glyph -> Int16 in
            if glyph.bounds.isEmpty {
                return 0
            }
            return Int16(clamping: Int(glyph.bounds.maxX))
        }

        let numberOfHMetrics = glyphs.count
        let codePoints = glyphs.compactMap(\.codepoint)
        let firstChar = UInt16(clamping: codePoints.min() ?? 0)
        let lastChar = UInt16(clamping: codePoints.max() ?? 0)
        let averageAdvance = averageAdvanceWidth(of: glyphs)
        let ranges = os2Ranges(for: codePoints)

        var tables: [PreparedTable] = [
            PreparedTable(
                tag: "OS/2",
                data: makeOS2Table(
                    averageAdvance: averageAdvance,
                    firstChar: firstChar,
                    lastChar: lastChar,
                    ranges: ranges
                )
            ),
            PreparedTable(tag: "cmap", data: makeCmapTable(glyphs: glyphs)),
            PreparedTable(
                tag: "glyf",
                data: build.glyfData
            ),
            PreparedTable(
                tag: "head",
                data: makeHeadTable(
                    timestamp: timestamp,
                    bounds: globalBounds,
                    longLoca: build.longLoca
                )
            ),
            PreparedTable(
                tag: "hhea",
                data: makeHheaTable(
                    advanceWidthMax: maxAdvance,
                    minLeftSideBearing: leftSideBearings.min() ?? 0,
                    minRightSideBearing: rightSideBearings.min() ?? 0,
                    xMaxExtent: xMaxExtents.max() ?? 0,
                    numberOfHMetrics: numberOfHMetrics
                )
            ),
            PreparedTable(
                tag: "hmtx",
                data: makeHmtxTable(
                    glyphs: glyphs,
                    leftSideBearings: leftSideBearings
                )
            ),
            PreparedTable(
                tag: "loca",
                data: build.locaData
            ),
            PreparedTable(
                tag: "maxp",
                data: makeMaxpTable(
                    glyphCount: glyphs.count,
                    maxPoints: maxPoints,
                    maxContours: maxContours
                )
            ),
            PreparedTable(
                tag: "name",
                data: makeNameTable(
                    latinFamily: resolvedFamily,
                    postScriptName: postScriptName,
                    cjk: ranges.hasHanzi,
                    cjkFamily: cjkFamily
                )
            ),
            PreparedTable(
                tag: "post",
                data: makePostTable()
            )
        ]

        // Script declarations: dlng/slng tell Windows/Word the font is designed
        // for Simplified Chinese (the same declaration Microsoft YaHei uses).
        if ranges.hasHanzi {
            tables.append(
                PreparedTable(
                    tag: "meta",
                    data: makeMetaTable(dlng: "zh-Hans", slng: "Hans, Hant, Latn")
                )
            )
        }

        tables.sort { $0.tag < $1.tag }
        let fontData = try assembleFont(tables: tables)

        return FontDataResult(
            data: fontData,
            familyName: resolvedFamily,
            postScriptName: postScriptName,
            glyphCount: glyphs.count
        )
    }

    private static func buildGlyph(
        record: GlyphRecord,
        codepoint: UInt32,
        normalized: NormalizedGlyph?
    ) -> BuiltGlyph {
        let resolvedNormalized = normalized ?? GlyphMetricsNormalizer.normalize(
            character: record.character,
            strokes: record.strokes,
            trackpadSize: record.trackpadSize
        )
        let integerContours = (resolvedNormalized?.contours ?? [])
            .map { contour in
                contour.map { point in
                    IntPoint(
                        x: Int16(clamping: Int(point.x.rounded())),
                        y: Int16(clamping: Int(point.y.rounded()))
                    )
                }
            }
            .filter { $0.count >= 3 }

        return BuiltGlyph(
            codepoint: codepoint,
            contours: integerContours,
            advanceWidth: max(200, resolvedNormalized?.advanceWidth ?? 600),
            data: Data(),
            bounds: integerBounds(integerContours)
        )
    }

    private static func buildNotDefGlyph() -> BuiltGlyph {
        let outer: [IntPoint] = [
            IntPoint(x: 80, y: 0),
            IntPoint(x: 80, y: 900),
            IntPoint(x: 920, y: 900),
            IntPoint(x: 920, y: 0)
        ]
        let inner: [IntPoint] = [
            IntPoint(x: 150, y: 70),
            IntPoint(x: 850, y: 70),
            IntPoint(x: 850, y: 830),
            IntPoint(x: 150, y: 830)
        ]
        let contours = [outer, inner]
        return BuiltGlyph(
            codepoint: nil,
            contours: contours,
            advanceWidth: 1000,
            data: Data(),
            bounds: integerBounds(contours)
        )
    }

    private static func buildImportedGlyph(
        _ imported: ImportedGlyph,
        codepoint: UInt32
    ) -> BuiltGlyph {
        let integerContours = imported.contours
            .map { contour in
                contour.map { point in
                    IntPoint(
                        x: Int16(clamping: Int(point.x.rounded())),
                        y: Int16(clamping: Int(point.y.rounded()))
                    )
                }
            }
            .filter { $0.count >= 3 }

        return BuiltGlyph(
            codepoint: codepoint,
            contours: integerContours,
            advanceWidth: max(200, min(1000, imported.advanceWidth)),
            data: Data(),
            bounds: integerBounds(integerContours)
        )
    }

    private static func buildSpaceGlyph() -> BuiltGlyph {
        BuiltGlyph(
            codepoint: 0x20,
            contours: [],
            advanceWidth: 240,
            data: Data(),
            bounds: Bounds(minX: 0, minY: 0, maxX: 0, maxY: 0)
        )
    }

    private static func buildGlyphTable(glyphs: [BuiltGlyph]) throws
        -> (glyphs: [BuiltGlyph], glyfData: Data, locaData: Data, longLoca: Bool) {
        var result = glyphs
        for index in result.indices {
            result[index].data = encodeSimpleGlyph(
                contours: result[index].contours,
                bounds: result[index].bounds
            )
        }

        var offsets: [UInt32] = []
        var glyf = Data()
        for glyph in result {
            offsets.append(UInt32(glyf.count))
            glyf.append(glyph.data)
            if glyf.count % 2 != 0 {
                glyf.append(0)
            }
        }
        offsets.append(UInt32(glyf.count))

        let longLoca = (offsets.last ?? 0) > 0x1FFFE
        var loca = Data()
        if longLoca {
            for offset in offsets {
                loca.appendUInt32(offset)
            }
        } else {
            for offset in offsets {
                loca.appendUInt16(UInt16(offset / 2))
            }
        }

        return (result, glyf, loca, longLoca)
    }

    private static func encodeSimpleGlyph(
        contours: [[IntPoint]],
        bounds: Bounds
    ) -> Data {
        guard !contours.isEmpty else { return Data() }

        var data = Data()
        data.appendInt16(Int16(contours.count))
        data.appendInt16(bounds.minX)
        data.appendInt16(bounds.minY)
        data.appendInt16(bounds.maxX)
        data.appendInt16(bounds.maxY)

        var endPoint = -1
        for contour in contours {
            endPoint += contour.count
            data.appendUInt16(UInt16(endPoint))
        }

        data.appendUInt16(0) // No TrueType instructions.

        let points = contours.flatMap { $0 }
        for _ in points {
            data.append(0x01) // On-curve, full signed 16-bit coordinate deltas.
        }

        var previousX = 0
        for point in points {
            data.appendInt16(Int16(Int(point.x) - previousX))
            previousX = Int(point.x)
        }

        var previousY = 0
        for point in points {
            data.appendInt16(Int16(Int(point.y) - previousY))
            previousY = Int(point.y)
        }

        return data
    }

    private static func makeHeadTable(
        timestamp: Int64,
        bounds: Bounds,
        longLoca: Bool
    ) -> Data {
        var data = Data()
        data.appendUInt32(0x00010000)
        data.appendUInt32(0x00010000)
        data.appendUInt32(0) // checkSumAdjustment, patched later.
        data.appendUInt32(0x5F0F3CF5)
        data.appendUInt16(0x000B)
        data.appendUInt16(1000)
        data.appendInt64(timestamp)
        data.appendInt64(timestamp)
        data.appendInt16(bounds.minX)
        data.appendInt16(bounds.minY)
        data.appendInt16(bounds.maxX)
        data.appendInt16(bounds.maxY)
        data.appendUInt16(0)
        data.appendUInt16(8)
        data.appendInt16(2)
        data.appendInt16(longLoca ? 1 : 0)
        data.appendInt16(0)
        return data
    }

    private static func makeHheaTable(
        advanceWidthMax: UInt16,
        minLeftSideBearing: Int16,
        minRightSideBearing: Int16,
        xMaxExtent: Int16,
        numberOfHMetrics: Int
    ) -> Data {
        var data = Data()
        data.appendUInt32(0x00010000)
        data.appendInt16(Int16(StrokeGeometry.fontAscender))
        data.appendInt16(Int16(StrokeGeometry.fontDescender))
        data.appendInt16(0)
        data.appendUInt16(advanceWidthMax)
        data.appendInt16(minLeftSideBearing)
        data.appendInt16(minRightSideBearing)
        data.appendInt16(xMaxExtent)
        data.appendInt16(1)
        data.appendInt16(0)
        data.appendInt16(0)
        data.appendInt16(0)
        data.appendInt16(0)
        data.appendInt16(0)
        data.appendInt16(0)
        data.appendInt16(0)
        data.appendUInt16(UInt16(clamping: numberOfHMetrics))
        return data
    }

    private static func makeMaxpTable(
        glyphCount: Int,
        maxPoints: Int,
        maxContours: Int
    ) -> Data {
        var data = Data()
        data.appendUInt32(0x00010000)
        data.appendUInt16(UInt16(clamping: glyphCount))
        data.appendUInt16(UInt16(clamping: maxPoints))
        data.appendUInt16(UInt16(clamping: maxContours))
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(1)
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(0)
        data.appendUInt16(0)
        return data
    }

    private struct OS2Ranges {
        var unicodeRange1: UInt32
        var unicodeRange2: UInt32
        var unicodeRange3: UInt32
        var unicodeRange4: UInt32
        var codePage1: UInt32
        var codePage2: UInt32
        var hasCJK: Bool
        var hasHanzi: Bool
    }

    /// OS/2 ulUnicodeRange bits in OpenType bit order (bit n lives in word
    /// n/32 at offset 31 - n%32), plus the CJK code pages Word uses to decide
    /// whether a font may be applied to Chinese text.
    private static func os2Ranges(for codePoints: [UInt32]) -> OS2Ranges {
        let bits: [(Int, ClosedRange<UInt32>)] = [
            (0, 0x0000...0x007F), (1, 0x0080...0x00FF), (2, 0x0100...0x017F),
            (3, 0x0180...0x024F), (7, 0x0370...0x03FF), (9, 0x0400...0x04FF),
            (31, 0x2000...0x206F), (32, 0x2070...0x209F), (33, 0x20A0...0x20CF),
            (35, 0x2100...0x214F), (37, 0x2190...0x21FF), (38, 0x2200...0x22FF),
            (42, 0x2460...0x24FF), (45, 0x25A0...0x25FF), (46, 0x2600...0x26FF),
            (48, 0x3000...0x303F), (49, 0x3040...0x309F), (50, 0x30A0...0x30FF),
            (52, 0x3130...0x318F), (54, 0x3200...0x32FF), (55, 0x3300...0x33FF),
            (56, 0xAC00...0xD7AF), (59, 0x4E00...0x9FFF), (59, 0x3400...0x4DBF),
            (61, 0xF900...0xFAFF), (65, 0xFE10...0xFE1F), (65, 0xFE30...0xFE4F),
            (68, 0xFF00...0xFFEF)
        ]
        var words: [UInt32] = [0, 0, 0, 0]
        var hasCJK = false
        var hasHanzi = false
        var hasHangul = false
        for codepoint in codePoints {
            for (bit, range) in bits where range.contains(codepoint) {
                words[bit / 32] |= (1 << UInt32(31 - bit % 32))
            }
            if isCJK(codepoint) { hasCJK = true }
            if (0x4E00...0x9FFF).contains(codepoint)
                || (0x3400...0x4DBF).contains(codepoint)
                || (0xF900...0xFAFF).contains(codepoint) {
                hasHanzi = true
            }
            if (0xAC00...0xD7AF).contains(codepoint) { hasHangul = true }
        }
        let codePage1: UInt32 = hasHanzi ? 0x0014_0001 : (hasHangul ? 0x000C_0001 : 0x0000_0001)
        return OS2Ranges(
            unicodeRange1: words[0],
            unicodeRange2: words[1],
            unicodeRange3: words[2],
            unicodeRange4: words[3],
            codePage1: codePage1,
            codePage2: 0,
            hasCJK: hasCJK || hasHanzi,
            hasHanzi: hasHanzi
        )
    }

    private static func makeOS2Table(
        averageAdvance: Int16,
        firstChar: UInt16,
        lastChar: UInt16,
        ranges: OS2Ranges
    ) -> Data {
        var data = Data()
        data.appendUInt16(4)
        data.appendInt16(averageAdvance)
        data.appendUInt16(400)
        data.appendUInt16(5)
        data.appendUInt16(0)

        // Subscript, superscript, and strikeout metrics.
        for _ in 0..<8 {
            data.appendInt16(0)
        }
        data.appendInt16(50)
        data.appendInt16(300)
        data.appendInt16(0)
        data.append(Data([2, 0, 5, 3, 0, 0, 0, 0, 0, 0])) // PANOSE

        data.appendUInt32(ranges.unicodeRange1)
        data.appendUInt32(ranges.unicodeRange2)
        data.appendUInt32(ranges.unicodeRange3)
        data.appendUInt32(ranges.unicodeRange4)
        data.append(contentsOf: Array("FLOR".utf8))
        data.appendUInt16(0x0040)
        data.appendUInt16(firstChar)
        data.appendUInt16(lastChar)
        data.appendInt16(Int16(StrokeGeometry.fontAscender))
        data.appendInt16(Int16(StrokeGeometry.fontDescender))
        data.appendInt16(0)
        data.appendUInt16(1000)
        data.appendUInt16(250)
        data.appendUInt32(ranges.codePage1)
        data.appendUInt32(ranges.codePage2)
        data.appendInt16(500)
        data.appendInt16(700)
        data.appendUInt16(0)
        data.appendUInt16(32)
        data.appendUInt16(0)
        return data
    }

    /// 'meta' table with dlng/slng language declarations. Layout matches the
    /// OpenType spec and opentype.js: a 16-byte header (version, flags,
    /// dataMaps offset, map count), then tag/offset/length maps whose offsets
    /// are relative to the table start, then UTF-8 payloads.
    // Name records for Word: en-US (0x0409) carries the Latin family name and
    // zh-CN (0x0804) carries a Chinese one. Word only offers a font in the
    // Chinese font list when the 2052 language records exist (as SimHei does).
    private static func makeNameTable(
        latinFamily: String,
        postScriptName: String,
        cjk: Bool,
        cjkFamily: String?
    ) -> Data {
        let subfamily = "Regular"
        let chineseFamily = cjkFamily ?? (latinFamily + " 手写")
        var entries: [(lang: UInt16, nameID: UInt16, value: String)] = [
            (0x0409, 1, latinFamily),
            (0x0409, 2, subfamily),
            (0x0409, 3, "\(postScriptName)-1.000"),
            (0x0409, 4, "\(latinFamily) \(subfamily)"),
            (0x0409, 5, "Version 1.000"),
            (0x0409, 6, postScriptName)
        ]
        if cjk {
            entries.append(contentsOf: [
                (lang: 0x0804, nameID: 1, value: chineseFamily),
                (lang: 0x0804, nameID: 2, value: subfamily),
                (lang: 0x0804, nameID: 4, value: chineseFamily + " " + subfamily)
            ])
        }

        let encoded = entries.map { entry -> (UInt16, UInt16, Data) in
            (entry.lang, entry.nameID, Data(entry.value.utf16.flatMap(\.bigEndianBytes)))
        }

        let stringOffset = 6 + 12 * encoded.count
        var stringStorage = Data()
        var recordData = Data()
        recordData.appendUInt16(0)
        recordData.appendUInt16(UInt16(encoded.count))
        recordData.appendUInt16(UInt16(stringOffset))

        for (language, nameID, value) in encoded {
            recordData.appendUInt16(3)
            recordData.appendUInt16(1)
            recordData.appendUInt16(language)
            recordData.appendUInt16(nameID)
            recordData.appendUInt16(UInt16(value.count))
            recordData.appendUInt16(UInt16(stringStorage.count))
            stringStorage.append(value)
        }
        recordData.append(stringStorage)
        return recordData
    }

    private static func makeMetaTable(dlng: String, slng: String?) -> Data {
        var entries: [(String, [UInt8])] = [("dlng", Array(dlng.utf8))]
        if let slng { entries.append(("slng", Array(slng.utf8))) }

        let dataMapsOffset = 16
        var offset = dataMapsOffset + 12 * entries.count
        var data = Data()
        data.appendUInt32(1) // version
        data.appendUInt32(0) // flags
        data.appendUInt32(UInt32(dataMapsOffset))
        data.appendUInt32(UInt32(entries.count))
        for (tag, bytes) in entries {
            data.append(contentsOf: Array(tag.utf8))
            data.appendUInt32(UInt32(offset))
            data.appendUInt32(UInt32(bytes.count))
            offset += bytes.count
        }
        for (_, bytes) in entries {
            data.append(contentsOf: bytes)
        }
        return data
    }

    private static func makeHmtxTable(
        glyphs: [BuiltGlyph],
        leftSideBearings: [Int16]
    ) -> Data {
        var data = Data()
        for index in glyphs.indices {
            data.appendUInt16(glyphs[index].advanceWidth)
            data.appendInt16(leftSideBearings[index])
        }
        return data
    }

    private static func makeCmapTable(glyphs: [BuiltGlyph]) -> Data {
        let mappings = glyphs.enumerated().compactMap { index, glyph -> (UInt32, UInt16)? in
            guard let codepoint = glyph.codepoint else { return nil }
            return (codepoint, UInt16(index))
        }.sorted { $0.0 < $1.0 }

        let segments = mappings + [(UInt32(0xFFFF), UInt16(0))]
        let segmentCount = segments.count
        let segCountX2 = segmentCount * 2
        let entrySelector = Int(floor(log2(Double(max(1, segmentCount)))))
        let searchRange = 2 * (1 << entrySelector)
        let rangeShift = segCountX2 - searchRange

        var subtable = Data()
        let length = 16 + 8 * segmentCount
        subtable.appendUInt16(4)
        subtable.appendUInt16(UInt16(clamping: length))
        subtable.appendUInt16(0)
        subtable.appendUInt16(UInt16(segCountX2))
        subtable.appendUInt16(UInt16(searchRange))
        subtable.appendUInt16(UInt16(entrySelector))
        subtable.appendUInt16(UInt16(rangeShift))

        for (codepoint, _) in segments {
            subtable.appendUInt16(UInt16(codepoint))
        }
        subtable.appendUInt16(0)
        for (codepoint, _) in segments {
            subtable.appendUInt16(UInt16(codepoint))
        }
        for (codepoint, glyphID) in segments {
            subtable.appendUInt16(UInt16(truncatingIfNeeded: Int(glyphID) - Int(codepoint)))
        }
        for _ in segments {
            subtable.appendUInt16(0)
        }

        var cmap = Data()
        cmap.appendUInt16(0)
        cmap.appendUInt16(2)
        let subtableOffset = UInt32(4 + 8 * 2)
        cmap.appendUInt16(0)
        cmap.appendUInt16(3)
        cmap.appendUInt32(subtableOffset)
        cmap.appendUInt16(3)
        cmap.appendUInt16(1)
        cmap.appendUInt32(subtableOffset)
        cmap.append(subtable)
        return cmap
    }

    private static func makePostTable() -> Data {
        var data = Data()
        data.appendUInt32(0x00030000)
        data.appendUInt32(0)
        data.appendInt16(-100)
        data.appendInt16(50)
        data.appendUInt32(0)
        data.appendUInt32(0)
        data.appendUInt32(0)
        data.appendUInt32(0)
        data.appendUInt32(0)
        return data
    }

    private static func assembleFont(
        tables initialTables: [PreparedTable]
    ) throws -> Data {
        var tables = initialTables
        let numTables = tables.count
        let entrySelector = Int(floor(log2(Double(numTables))))
        let searchRange = 16 * (1 << entrySelector)
        let rangeShift = numTables * 16 - searchRange

        var offset = 12 + 16 * numTables
        for index in tables.indices {
            tables[index].offset = offset
            tables[index].checksum = tableChecksum(tables[index].data)
            offset += paddedLength(tables[index].data.count)
            guard offset < Int(Int32.max) else {
                throw FontBuildError.glyphDataTooLarge
            }
        }

        var font = Data()
        font.appendUInt32(0x00010000)
        font.appendUInt16(UInt16(numTables))
        font.appendUInt16(UInt16(searchRange))
        font.appendUInt16(UInt16(entrySelector))
        font.appendUInt16(UInt16(rangeShift))

        for table in tables {
            font.append(contentsOf: table.tag.utf8)
            font.appendUInt32(table.checksum)
            font.appendUInt32(UInt32(table.offset))
            font.appendUInt32(UInt32(table.data.count))
        }

        var headOffset: Int?
        for table in tables {
            if table.tag == "head" {
                headOffset = table.offset
            }
            font.append(table.data)
            let padding = paddedLength(table.data.count) - table.data.count
            if padding > 0 {
                font.append(Data(count: padding))
            }
        }

        guard let resolvedHeadOffset = headOffset else {
            throw FontBuildError.glyphDataTooLarge
        }

        let adjustment = 0xB1B0AFBA &- tableChecksum(font)
        font.replaceSubrange(
            (resolvedHeadOffset + 8)..<(resolvedHeadOffset + 12),
            with: Data(beUInt32: adjustment)
        )
        return font
    }

    private static func tableChecksum(_ input: Data) -> UInt32 {
        var data = input
        let padding = paddedLength(data.count) - data.count
        if padding > 0 {
            data.append(Data(count: padding))
        }

        var sum: UInt32 = 0
        var index = 0
        while index < data.count {
            let word = (UInt32(data[index]) << 24)
                | (UInt32(data[index + 1]) << 16)
                | (UInt32(data[index + 2]) << 8)
                | UInt32(data[index + 3])
            sum &+= word
            index += 4
        }
        return sum
    }

    private static func paddedLength(_ length: Int) -> Int {
        (length + 3) & ~3
    }

    private static func integerBounds(_ contours: [[IntPoint]]) -> Bounds {
        let points = contours.flatMap { $0 }
        guard let first = points.first else {
            return Bounds(minX: 0, minY: 0, maxX: 0, maxY: 0)
        }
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
        return Bounds(minX: minX, minY: minY, maxX: maxX, maxY: maxY)
    }

    private static func globalBounds(of glyphs: [BuiltGlyph]) -> Bounds {
        let nonEmpty = glyphs.filter { !$0.bounds.isEmpty }
        guard let first = nonEmpty.first else {
            return Bounds(minX: 0, minY: 0, maxX: 0, maxY: 0)
        }
        var result = first.bounds
        for glyph in nonEmpty.dropFirst() {
            result.minX = min(result.minX, glyph.bounds.minX)
            result.minY = min(result.minY, glyph.bounds.minY)
            result.maxX = max(result.maxX, glyph.bounds.maxX)
            result.maxY = max(result.maxY, glyph.bounds.maxY)
        }
        return result
    }

    private static func averageAdvanceWidth(of glyphs: [BuiltGlyph]) -> Int16 {
        guard !glyphs.isEmpty else { return 0 }
        let total = glyphs.reduce(0) { $0 + Int($1.advanceWidth) }
        return Int16(clamping: total / glyphs.count)
    }

    private static func isCJK(_ codepoint: UInt32) -> Bool {
        (0x3400...0x4DBF).contains(codepoint)
            || (0x4E00...0x9FFF).contains(codepoint)
            || (0xF900...0xFAFF).contains(codepoint)
    }

    private static func defaultFamilyName(for date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyyMMdd-HHmm"
        return "Fluorine Hand \(formatter.string(from: date))"
    }

    private static func sanitizedFamilyName(_ input: String) -> String {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? "Fluorine Hand" : trimmed
    }

    private static func sanitizedPostScriptName(_ input: String) -> String {
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-"))
        let scalars = input.unicodeScalars.map { scalar -> Character in
            allowed.contains(scalar) ? Character(String(scalar)) : "-"
        }
        var name = String(scalars)
        while name.contains("--") {
            name = name.replacingOccurrences(of: "--", with: "-")
        }
        name = name.trimmingCharacters(in: CharacterSet(charactersIn: "-"))
        if name.isEmpty {
            name = "FluorineHand"
        }
        return String(name.prefix(63))
    }
}

private extension Data {
    mutating func appendUInt16(_ value: UInt16) {
        append(UInt8((value >> 8) & 0xFF))
        append(UInt8(value & 0xFF))
    }

    mutating func appendInt16(_ value: Int16) {
        appendUInt16(UInt16(bitPattern: value))
    }

    mutating func appendUInt32(_ value: UInt32) {
        append(UInt8((value >> 24) & 0xFF))
        append(UInt8((value >> 16) & 0xFF))
        append(UInt8((value >> 8) & 0xFF))
        append(UInt8(value & 0xFF))
    }

    mutating func appendInt64(_ value: Int64) {
        let unsigned = UInt64(bitPattern: value)
        for shift in stride(from: 56, through: 0, by: -8) {
            append(UInt8((unsigned >> UInt64(shift)) & 0xFF))
        }
    }

    init(beUInt32 value: UInt32) {
        self.init()
        appendUInt32(value)
    }
}

private extension UInt16 {
    var bigEndianBytes: [UInt8] {
        [UInt8((self >> 8) & 0xFF), UInt8(self & 0xFF)]
    }
}
