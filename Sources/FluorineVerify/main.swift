import Carbon.HIToolbox
import CoreGraphics
import CoreText
import FluorineCore
import Foundation

func require(_ condition: @autoclosure () -> Bool, _ message: String) {
    guard condition() else {
        fputs("FAIL: \(message)\n", stderr)
        exit(1)
    }
}

func unwrap<T>(_ value: T?, _ message: String) -> T {
    guard let value else {
        fputs("FAIL: \(message)\n", stderr)
        exit(1)
    }
    return value
}

do {
    let directory = FileManager.default.temporaryDirectory
        .appendingPathComponent("fluorine-verify-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: directory) }

    let storeURL = directory.appendingPathComponent("strokes.json")
    let store = try StrokeStore(fileURL: storeURL)
    let sampleStroke = Stroke(points: [
        TrackpadPoint(x: 0.4, y: 0.3, time: 1),
        TrackpadPoint(x: 0.6, y: 0.7, time: 2)
    ])
    try store.save(
        character: "A",
        strokes: [sampleStroke],
        trackpadSize: TrackpadSize(width: 640, height: 390)
    )
    let reloaded = try StrokeStore(fileURL: storeURL)
    require(reloaded.record(for: "A")?.strokes == [sampleStroke], "stroke store round trip")

    let trackpadSize = TrackpadSize(width: 640, height: 390)
    let guide = WritingGuide.square(for: trackpadSize)
    require(
        abs(guide.width * trackpadSize.width - guide.height * trackpadSize.height) < 0.001,
        "writing guide must be physically square"
    )

    let sampleParagraph = "Hello 世界，Hello！"
    let unique = ParagraphPlanner.uniqueVisibleCharacters(in: sampleParagraph)
    require(unique == ["H", "e", "l", "o", "世", "界", "，", "！"], "paragraph order is preserved and deduplicated")
    let missing = ParagraphPlanner.missingCharacters(in: sampleParagraph) { character in
        ["H", "e", "l", "o"].contains(character)
    }
    require(missing == ["世", "界", "，", "！"], "only missing paragraph characters enter the queue")
    require(
        ParagraphPlanner.rerecordQueue(for: "\n世 界世，") == ["世", "界", "，"],
        "selection creates a re-record queue in selection order"
    )

    let docxSource = directory.appendingPathComponent("docx-source", isDirectory: true)
    let wordDirectory = docxSource.appendingPathComponent("word", isDirectory: true)
    try FileManager.default.createDirectory(
        at: wordDirectory,
        withIntermediateDirectories: true
    )
    let documentXML = """
    <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:r><w:t xml:space="preserve">Hello </w:t></w:r><w:r><w:t>世界</w:t></w:r></w:p>
        <w:p><w:r><w:t>第二行</w:t><w:tab/><w:t>Tab</w:t></w:r></w:p>
      </w:body>
    </w:document>
    """
    try Data(documentXML.utf8).write(
        to: wordDirectory.appendingPathComponent("document.xml")
    )
    let docxURL = directory.appendingPathComponent("sample.docx")
    let zipProcess = Process()
    zipProcess.executableURL = URL(fileURLWithPath: "/usr/bin/zip")
    zipProcess.arguments = ["-q", "-r", docxURL.path, "word"]
    zipProcess.currentDirectoryURL = docxSource
    try zipProcess.run()
    zipProcess.waitUntilExit()
    require(zipProcess.terminationStatus == 0, "test DOCX archive created")
    let extractedDOCX = try DocumentTextExtractor.extractText(from: docxURL)
    require(
        extractedDOCX == "Hello 世界\n第二行\tTab",
        "DOCX paragraphs and text runs are extracted"
    )

    func point(_ u: Double, _ v: Double, _ time: Double) -> TrackpadPoint {
        TrackpadPoint(
            x: guide.x + guide.width * u,
            y: guide.y + guide.height * v,
            time: time
        )
    }

    let document = CaptureDocument(glyphs: [
        "A": GlyphRecord(
            character: "A",
            strokes: [
                Stroke(points: [
                    point(0.15, 0.05, 0.0),
                    point(0.50, 0.95, 0.2),
                    point(0.85, 0.05, 0.4)
                ]),
                Stroke(points: [
                    point(0.30, 0.38, 0.6),
                    point(0.70, 0.38, 0.8)
                ])
            ],
            trackpadSize: trackpadSize
        ),
        "我": GlyphRecord(
            character: "我",
            strokes: [
                Stroke(points: [
                    point(0.2, 0.8, 1.0),
                    point(0.8, 0.8, 1.2)
                ]),
                Stroke(points: [
                    point(0.5, 0.9, 1.4),
                    point(0.5, 0.1, 1.6)
                ])
            ],
            trackpadSize: trackpadSize
        )
    ])

    let outline = StrokeGeometry.outlineContour(
        centerline: [
            CGPoint(x: 100, y: 100),
            CGPoint(x: 300, y: 200),
            CGPoint(x: 500, y: 300)
        ]
    )
    require(outline.count > 10, "stroke outline has enough points")
    require(StrokeGeometry.signedArea(outline) < 0, "outer contour is clockwise")

    func letterA(
        scale: Double,
        centerU: Double,
        centerV: Double
    ) -> [Stroke] {
        func scaledPoints(
            _ coordinates: [(Double, Double)],
            startTime: Double
        ) -> Stroke {
            Stroke(points: coordinates.enumerated().map { index, coordinate in
                let u = centerU + (coordinate.0 - 0.5) * scale
                let v = centerV + (coordinate.1 - 0.5) * scale
                return point(u, v, startTime + Double(index) * 0.1)
            })
        }
        return [
            scaledPoints(
                [(0.20, 0.05), (0.50, 0.95), (0.80, 0.05)],
                startTime: 0
            ),
            scaledPoints(
                [(0.34, 0.38), (0.66, 0.38)],
                startTime: 0.5
            )
        ]
    }

    let smallA = GlyphMetricsNormalizer.normalize(
        character: "A",
        strokes: letterA(scale: 0.24, centerU: 0.30, centerV: 0.32),
        trackpadSize: trackpadSize
    )
    let largeA = GlyphMetricsNormalizer.normalize(
        character: "A",
        strokes: letterA(scale: 0.82, centerU: 0.56, centerV: 0.63),
        trackpadSize: trackpadSize
    )
    require(smallA != nil && largeA != nil, "A shapes normalize")
    let firstA = smallA!
    let secondA = largeA!
    require(abs(firstA.bounds.height - 640) < 2, "A normalized to cap height")
    require(abs(firstA.bounds.y - 100) < 2, "A aligned to baseline")
    require(abs(firstA.bounds.width - secondA.bounds.width) < 10, "A size is stable")
    require(abs(Int(firstA.advanceWidth) - Int(secondA.advanceWidth)) <= 16, "A advance is stable")
    require(firstA.advanceWidth <= 560, "A advance is compact")
    require(
        abs(Double(firstA.centroid.x) - Double(firstA.advanceWidth) / 2) < 1.5,
        "A optical center aligns with its advance center"
    )

    let lowerO = GlyphMetricsNormalizer.normalize(
        character: "o",
        strokes: [
            Stroke(points: [
                point(0.30, 0.35, 0),
                point(0.70, 0.35, 0.1),
                point(0.70, 0.65, 0.2),
                point(0.30, 0.65, 0.3),
                point(0.30, 0.35, 0.4)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    require(abs(lowerO.bounds.height - 470) < 2, "x-height glyph has normalized height")
    require(abs(lowerO.bounds.y - 100) < 2, "x-height glyph sits on baseline")

    let lowerG = GlyphMetricsNormalizer.normalize(
        character: "g",
        strokes: [
            Stroke(points: [
                point(0.5, 0.1, 0),
                point(0.5, 0.9, 0.2)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    require(abs(lowerG.bounds.y - (-150)) < 2, "descender glyph extends below baseline")
    require(abs(lowerG.bounds.maxY - 570) < 2, "descender glyph aligns at x-height top")

    let chineseLine = GlyphMetricsNormalizer.normalize(
        character: "一",
        strokes: [
            Stroke(points: [
                point(0.1, 0.5, 0),
                point(0.9, 0.5, 0.2)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    let chineseComplex = GlyphMetricsNormalizer.normalize(
        character: "我",
        strokes: [
            Stroke(points: [
                point(0.2, 0.8, 0),
                point(0.8, 0.8, 0.2)
            ]),
            Stroke(points: [
                point(0.5, 0.9, 0.4),
                point(0.5, 0.1, 0.6)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    require(chineseLine.advanceWidth >= 820 && chineseLine.advanceWidth <= 920, "wide CJK uses a compact proportional advance")
    require(chineseComplex.advanceWidth >= 520 && chineseComplex.advanceWidth <= 680, "complex CJK uses a compact proportional advance")
    require(chineseComplex.advanceWidth < chineseLine.advanceWidth, "narrower CJK gets a narrower advance")
    require(abs(max(chineseLine.bounds.width, chineseLine.bounds.height) - 814) < 3, "simple CJK follows its complexity target")
    require(abs(max(chineseComplex.bounds.width, chineseComplex.bounds.height) - 839) < 3, "complex CJK follows its complexity target")
    require(max(chineseComplex.bounds.width, chineseComplex.bounds.height) >
            max(chineseLine.bounds.width, chineseLine.bounds.height),
            "complex CJK is not shrunk below a simple CJK glyph")
    require(abs(Double(chineseLine.centroid.x) - Double(chineseLine.advanceWidth) / 2) < 1.5, "CJK optical center X is consistent")
    require(abs(Double(chineseLine.centroid.y) - 500) < 1.5, "CJK optical center Y is consistent")
    require(abs(Double(chineseComplex.centroid.x) - Double(chineseComplex.advanceWidth) / 2) < 1.5, "CJK complex center X is consistent")
    require(abs(Double(chineseComplex.centroid.y) - 500) < 1.5, "CJK complex center Y is consistent")

    let narrowCJK = GlyphMetricsNormalizer.normalize(
        character: "丨",
        strokes: [
            Stroke(points: [
                point(0.5, 0.1, 0),
                point(0.5, 0.9, 0.2)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    require(narrowCJK.advanceWidth == 200, "narrow CJK gets a compact minimum advance")

    let smallerLine = GlyphMetricsNormalizer.normalize(
        character: "一",
        strokes: [
            Stroke(points: [
                point(0.25, 0.5, 0),
                point(0.75, 0.5, 0.2)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    require(smallerLine.advanceWidth < chineseLine.advanceWidth - 50, "smaller handwriting keeps a smaller target size")

    let chineseComma = GlyphMetricsNormalizer.normalize(
        character: "，",
        strokes: [
            Stroke(points: [
                point(0.45, 0.6, 0),
                point(0.55, 0.7, 0.1),
                point(0.45, 0.8, 0.2)
            ])
        ],
        trackpadSize: trackpadSize
    )!
    require(chineseComma.advanceWidth == 360, "full-width punctuation keeps a compact advance")
    require(abs(max(chineseComma.bounds.width, chineseComma.bounds.height) - 190) < 2, "full-width punctuation is not enlarged to CJK size")

    let period = GlyphMetricsNormalizer.normalize(
        character: ".",
        strokes: [
            Stroke(points: [point(0.72, 0.22, 0)])
        ],
        trackpadSize: trackpadSize
    )!
    require(abs(max(period.bounds.width, period.bounds.height) - 130) < 2, "dot normalized to punctuation size")
    require(period.advanceWidth == 240, "dot keeps punctuation advance")
    require(abs(Double(period.centroid.x) - 120) < 1.5, "dot optical center is centered")

    let result = try TrueTypeFontBuilder.build(
        document: document,
        outputDirectory: directory,
        familyName: "Fluorine Test",
        now: Date(timeIntervalSince1970: 1_700_000_000)
    )
    require(result.glyphCount == 4, "notdef, two writable glyphs, and space")
    let fontData = try Data(contentsOf: result.fileURL)
    require(Array(fontData.prefix(4)) == [0x00, 0x01, 0x00, 0x00], "TrueType sfnt header")

    let descriptors = CTFontManagerCreateFontDescriptorsFromData(fontData as CFData)
        as? [CTFontDescriptor]
    require(descriptors?.count == 1, "CoreText accepts the generated font")
    guard let descriptor = descriptors?.first else {
        exit(1)
    }
    let font = CTFontCreateWithFontDescriptor(descriptor, 64, nil)
    require(CTFontGetGlyphCount(font) == 4, "CoreText sees all glyphs")

    let characters = Array("A".utf16)
    var glyphs = [CGGlyph](repeating: 0, count: characters.count)
    let mapped = characters.withUnsafeBufferPointer { characterBuffer in
        glyphs.withUnsafeMutableBufferPointer { glyphBuffer in
            CTFontGetGlyphsForCharacters(
                font,
                characterBuffer.baseAddress!,
                glyphBuffer.baseAddress!,
                characters.count
            )
        }
    }
    require(mapped && glyphs[0] != 0, "CoreText maps A through cmap")
    let path = CTFontCreatePathForGlyph(font, glyphs[0], nil)
    require((path?.boundingBox.width ?? 0) > 10, "CoreText builds an outline for A")
    var coreTextAdvance = CGSize.zero
    glyphs.withUnsafeBufferPointer { glyphBuffer in
        _ = CTFontGetAdvancesForGlyphs(
            font,
            .horizontal,
            glyphBuffer.baseAddress!,
            &coreTextAdvance,
            1
        )
    }
    let pathBounds = path!.boundingBox
    require(abs(pathBounds.minY - 6.4) < 0.5, "CoreText baseline matches normalized font metrics")
    require(abs(pathBounds.height - 40.96) < 0.5, "CoreText cap height matches normalized font metrics")
    let documentANormal = unwrap(
        GlyphMetricsNormalizer.normalize(
            character: "A",
            strokes: document.glyphs["A"]!.strokes,
            trackpadSize: trackpadSize
        ),
        "document A normalizes"
    )
    let expectedAdvance = CGFloat(documentANormal.advanceWidth) / 1000 * 64
    require(
        abs(coreTextAdvance.width - expectedAdvance) < 0.7,
        "CoreText advance matches normalized spacing"
    )
    require(
        Int(documentANormal.advanceWidth) - Int(documentANormal.bounds.width.rounded()) <= 100,
        "Latin spacing stays compact"
    )

    let imported = try ImportedFont(fileURL: result.fileURL)
    require(imported.hasGlyph(for: "A"), "partial TTF can be reopened")
    require(!imported.hasGlyph(for: "B"), "partial TTF reports missing glyphs")
    require(imported.supportedBMPCharacters().contains("A"), "partial TTF lists supported characters")

    let mergedDocument = CaptureDocument(glyphs: [
        "B": GlyphRecord(
            character: "B",
            strokes: [
                Stroke(points: [
                    point(0.2, 0.1, 0),
                    point(0.2, 0.9, 0.2),
                    point(0.75, 0.75, 0.4)
                ])
            ],
            trackpadSize: trackpadSize
        )
    ])
    let importedA = unwrap(imported.glyph(for: "A"), "A exists in imported TTF")
    let normalizedB = unwrap(
        GlyphMetricsNormalizer.normalize(
            character: "B",
            strokes: mergedDocument.glyphs["B"]!.strokes,
            trackpadSize: trackpadSize
        ),
        "B normalizes immediately"
    )
    let merged = try TrueTypeFontBuilder.build(
        document: mergedDocument,
        outputDirectory: directory.appendingPathComponent("Merged"),
        importedGlyphs: ["A": importedA],
        normalizedGlyphs: ["B": normalizedB],
        familyName: "Fluorine Merged",
        now: Date(timeIntervalSince1970: 1_700_000_100)
    )
    let mergedData = try Data(contentsOf: merged.fileURL)
    let mergedDescriptor = unwrap(
        (CTFontManagerCreateFontDescriptorsFromData(mergedData as CFData)
            as? [CTFontDescriptor])?.first,
        "merged font is accepted by CoreText"
    )
    let mergedFont = CTFontCreateWithFontDescriptor(mergedDescriptor, 48, nil)
    let mergedCharacters = Array("AB".utf16)
    var mergedGlyphs = [CGGlyph](repeating: 0, count: mergedCharacters.count)
    let mergedMapped = mergedCharacters.withUnsafeBufferPointer { characterBuffer in
        mergedGlyphs.withUnsafeMutableBufferPointer { glyphBuffer in
            CTFontGetGlyphsForCharacters(
                mergedFont,
                characterBuffer.baseAddress!,
                glyphBuffer.baseAddress!,
                mergedCharacters.count
            )
        }
    }
    require(mergedMapped && mergedGlyphs[0] != 0 && mergedGlyphs[1] != 0, "merged font keeps old and new glyphs")
    require(CTFontCreatePathForGlyph(mergedFont, mergedGlyphs[0], nil) != nil, "imported glyph has an outline")
    require(CTFontCreatePathForGlyph(mergedFont, mergedGlyphs[1], nil) != nil, "new glyph has an outline")
    var processRegistrationError: Unmanaged<CFError>?
    let processRegistered = CTFontManagerRegisterFontsForURL(
        merged.fileURL as CFURL,
        .process,
        &processRegistrationError
    )
    require(processRegistered, "exported font can be registered through CoreText")
    require(
        CTFontManagerGetScopeForURL(merged.fileURL as CFURL) == .process,
        "CoreText reports the active font registration scope"
    )
    var processUnregistrationError: Unmanaged<CFError>?
    require(
        CTFontManagerUnregisterFontsForURL(
            merged.fileURL as CFURL,
            .process,
            &processUnregistrationError
        ),
        "CoreText registration can be replaced"
    )

    require(!IsSecureEventInputEnabled(), "Secure Input is disabled")
    var escapeReference: EventHotKeyRef?
    let escapeStatus = RegisterEventHotKey(
        UInt32(kVK_Escape),
        0,
        EventHotKeyID(signature: 0x464C4F52, id: 99),
        GetApplicationEventTarget(),
        OptionBits(kEventHotKeyExclusive),
        &escapeReference
    )
    if escapeStatus == noErr, let escapeReference {
        UnregisterEventHotKey(escapeReference)
        print("OK: bare Esc registration is available")
    } else if escapeStatus == eventInternalErr {
        print("SKIP: global hotkeys are unavailable in this sandbox/non-Aqua process")
        print("      Fluorine itself refuses to enter capture mode if Esc registration fails.")
    } else {
        require(false, "bare Esc can be registered globally (OSStatus \(escapeStatus))")
    }

    print("OK: storage, normalization, geometry, TrueType writer, and CoreText validation passed")
    print(result.fileURL.path)
} catch {
    fputs("FAIL: \(error)\n", stderr)
    exit(1)
}
