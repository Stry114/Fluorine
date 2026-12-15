import AppKit
import ApplicationServices
import Carbon.HIToolbox
import CoreText
import FluorineCore
import Foundation
import UniformTypeIdentifiers

final class AppController: NSObject {
    let characters: [String]

    private var store: StrokeStore?
    private var mainWindow: NSWindow?
    private var studioView: StudioView?
    private var captureController: CaptureController?

    private var statusMessage = ""
    private var paragraphText = ""
    private var paragraphURL: URL?
    private var selectedRange = NSRange(location: 0, length: 0)

    private var importedFont: ImportedFont?
    private var correctedGlyphs: [String: NormalizedGlyph] = [:]
    private var previewFontDescriptor: CTFontDescriptor?
    private var previewFontNeedsRebuild = true

    private var activeQueue: [String] = []
    private var activeQueueIndex = 0
    private var activeCaptureIsRerecord = false
    private var strokeWidth = 28

    private var accessibilityPromptShown = false
    private var waitingForAccessibility = false

    override init() {
        characters = Self.loadCharacters()
        super.init()
        let storedStrokeWidth = UserDefaults.standard.integer(forKey: "Fluorine.strokeWidth")
        strokeWidth = storedStrokeWidth == 0
            ? 28
            : min(100, max(20, storedStrokeWidth))
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(applicationDidBecomeActive(_:)),
            name: NSApplication.didBecomeActiveNotification,
            object: nil
        )
        do {
            let fileURL = try StrokeStore.defaultFileURL()
            store = try StrokeStore(fileURL: fileURL)
            ensureCorrectionsForStoredGlyphs()
        } catch {
            store = nil
            statusMessage = "无法读取或创建数据文件：\(error.localizedDescription)"
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    private static func loadCharacters() -> [String] {
        let directory = try? StrokeStore.defaultFileURL().deletingLastPathComponent()
        let fileURL = directory?.appendingPathComponent("characters.txt", isDirectory: false)
        let environmentValue = ProcessInfo.processInfo.environment["FLUORINE_CHARACTERS"]

        let source: String?
        if let fileURL, let data = try? Data(contentsOf: fileURL) {
            source = String(data: data, encoding: .utf8)
        } else {
            source = environmentValue
        }

        guard let source, !source.isEmpty else {
            return GlyphCatalog.defaultCharacters
        }

        var seen = Set<String>()
        let characters = source.unicodeScalars.compactMap { scalar -> String? in
            guard scalar.value >= 0x20,
                  !CharacterSet.whitespacesAndNewlines.contains(scalar) else {
                return nil
            }
            let value = String(scalar)
            return seen.insert(value).inserted ? value : nil
        }
        return characters.isEmpty ? GlyphCatalog.defaultCharacters : characters
    }

    func showMainWindow() {
        if mainWindow == nil {
            createMainWindow()
        }
        refreshStudio(rebuildParagraph: true)
        NSApp.activate(ignoringOtherApps: true)
        mainWindow?.makeKeyAndOrderFront(nil)
        if let studioView {
            mainWindow?.makeFirstResponder(studioView.paragraphTextView)
        }
    }

    func applicationWillTerminate() {
        captureController?.shutdown()
        captureController = nil
    }

    func requestOpenText() {
        guard captureController == nil else { return }
        openTextPanel()
    }

    func requestOpenFont() {
        guard captureController == nil else { return }
        openFontPanel()
    }

    func requestExportFont() {
        guard captureController == nil else { return }
        exportFont()
    }

    private func createMainWindow() {
        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1220, height: 800),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Fluorine — 段落预览与按序录入"
        window.minSize = NSSize(width: 1040, height: 700)
        window.isReleasedWhenClosed = false
        window.backgroundColor = Palette.background
        window.appearance = NSAppearance(named: .darkAqua)
        window.center()

        let view = StudioView(frame: NSRect(x: 0, y: 0, width: 1220, height: 800))
        view.autoresizingMask = [.width, .height]
        view.onAction = { [weak self] action in
            self?.handle(action)
        }
        window.contentView = view

        mainWindow = window
        studioView = view
    }

    private func handle(_ action: StudioAction) {
        guard captureController == nil else { return }
        switch action {
        case .openText:
            openTextPanel()
        case .openFont:
            openFontPanel()
        case .nextMissing:
            beginNextCapture()
        case .rerecordSelection:
            beginRerecordFromSelection()
        case .exportFont:
            exportFont()
        case .selectionChanged(let range):
            selectedRange = clampedRange(range, in: paragraphText)
            refreshStudio(rebuildParagraph: false)
        case .strokeWidthChanged(let width):
            setStrokeWidth(width)
        }
    }

    private func ensureCorrectionsForStoredGlyphs(
        forcing forcedCharacters: Set<String> = []
    ) {
        guard let store else {
            correctedGlyphs.removeAll()
            return
        }

        let storedCharacters = Set(store.document.glyphs.keys)
        correctedGlyphs = correctedGlyphs.filter { storedCharacters.contains($0.key) }

        for (character, record) in store.document.glyphs
        where forcedCharacters.contains(character) || correctedGlyphs[character] == nil {
            if let normalized = GlyphMetricsNormalizer.normalize(
                character: character,
                strokes: record.strokes,
                trackpadSize: record.trackpadSize,
                strokeRadius: CGFloat(strokeWidth) / 2
            ) {
                correctedGlyphs[character] = normalized
            } else {
                correctedGlyphs.removeValue(forKey: character)
            }
        }
    }

    private func refreshStudio(rebuildParagraph: Bool) {
        guard let studioView else { return }
        selectedRange = clampedRange(selectedRange, in: paragraphText)
        let missing = missingCharactersInParagraph()
        let selectedText = selectedString()
        let selectedCharacters = uniqueVisibleCharacters(in: selectedText)

        let targetCharacter: String?
        let targetMode: StudioTargetMode?
        if let firstSelected = selectedCharacters.first {
            targetCharacter = firstSelected
            targetMode = .rerecord
        } else if let firstMissing = missing.first {
            targetCharacter = firstMissing
            targetMode = .nextMissing
        } else {
            targetCharacter = nil
            targetMode = nil
        }

        if statusMessage.isEmpty, !paragraphText.isEmpty {
            if missing.isEmpty {
                statusMessage = AXIsProcessTrusted()
                    ? "文段中的字符都已录入。可选中文段后按 R 重新录入。"
                    : "文段中的字符都已录入。首次书写前请按 Return 开启辅助功能权限。"
            } else {
                statusMessage = AXIsProcessTrusted()
                    ? "文段已打开。按 Return 依次录入未录入字符。"
                    : "文段已打开。首次书写前按 Return 开启辅助功能权限。"
            }
        }

        let state = StudioState(
            paragraphName: paragraphURL?.lastPathComponent
                ?? (paragraphText.isEmpty ? "尚未打开文段" : "未命名文段"),
            paragraphText: paragraphText,
            missingCharacters: missing,
            targetCharacter: targetCharacter,
            targetMode: targetMode,
            statusMessage: statusMessage,
            recordedCount: store?.document.glyphs.count ?? 0,
            importedFontName: importedFont?.familyName,
            selectionText: String(selectedText.prefix(28)),
            strokeWidth: strokeWidth
        )

        let attributedParagraph = rebuildParagraph
            ? makeParagraphAttributedString(fontSize: 28)
            : nil
        studioView.update(
            state: state,
            attributedParagraph: attributedParagraph,
            rebuildParagraph: rebuildParagraph
        )

        if rebuildParagraph, captureController == nil {
            mainWindow?.makeFirstResponder(studioView.paragraphTextView)
        }
    }

    private func openTextPanel() {
        let panel = NSOpenPanel()
        panel.title = "打开文段"
        panel.prompt = "打开"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        let docxType = UTType(filenameExtension: "docx")
        panel.allowedContentTypes = [.text] + (docxType.map { [$0] } ?? [])
        guard panel.runModal() == .OK, let url = panel.url else { return }

        do {
            let text = try DocumentTextExtractor.extractText(from: url)
            paragraphText = text
            paragraphURL = url
            selectedRange = NSRange(location: 0, length: 0)
            activeQueue = []
            activeQueueIndex = 0
            statusMessage = text.isEmpty
                ? "文段为空。请选择包含文字的文件。"
                : "已打开文段：\(url.lastPathComponent)。按 Return 按顺序录入未录入字符。"
            refreshStudio(rebuildParagraph: true)
        } catch {
            statusMessage = "打开文段失败：\(error.localizedDescription)"
            refreshStudio(rebuildParagraph: false)
        }
    }

    private func setStrokeWidth(_ newValue: Int) {
        let clamped = min(100, max(20, newValue))
        guard clamped != strokeWidth else { return }
        strokeWidth = clamped
        UserDefaults.standard.set(clamped, forKey: "Fluorine.strokeWidth")
        let storedKeys = store.map { Array($0.document.glyphs.keys) } ?? []
        ensureCorrectionsForStoredGlyphs(
            forcing: Set(storedKeys)
        )
        previewFontNeedsRebuild = true
        statusMessage = "笔画粗细已调整为 \(clamped) / 1000 em，所有已录入字形已重新校正。"
        refreshStudio(rebuildParagraph: true)
    }

    private func openFontPanel() {
        let panel = NSOpenPanel()
        panel.title = "打开半成品 TTF / OTF"
        panel.prompt = "作为底稿打开"
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = false
        let fontTypes = [
            UTType(filenameExtension: "ttf"),
            UTType(filenameExtension: "otf")
        ].compactMap { $0 }
        panel.allowedContentTypes = fontTypes.isEmpty ? [.font] : fontTypes
        guard panel.runModal() == .OK, let url = panel.url else { return }

        do {
            let font = try ImportedFont(fileURL: url)
            importedFont = font
            let presentInParagraph = uniqueVisibleCharacters(in: paragraphText)
                .filter { font.hasGlyph(for: $0) }
                .count
            statusMessage = paragraphText.isEmpty
                ? "已打开半成品字体：\(font.familyName)。打开文段即可继续。"
                : "已打开半成品字体：\(font.familyName)。本段已有 \(presentInParagraph) 个字符可直接使用。"
            refreshStudio(rebuildParagraph: true)
        } catch {
            statusMessage = "打开字体失败：\(error.localizedDescription)"
            refreshStudio(rebuildParagraph: false)
        }
    }

    private func missingCharactersInParagraph() -> [String] {
        ParagraphPlanner.missingCharacters(in: paragraphText) { character in
            hasGlyph(for: character)
        }
    }

    private func hasGlyph(for character: String) -> Bool {
        if let record = store?.record(for: character), !record.strokes.isEmpty {
            return true
        }
        return importedFont?.hasGlyph(for: character) ?? false
    }

    private func uniqueVisibleCharacters(in text: String) -> [String] {
        ParagraphPlanner.uniqueVisibleCharacters(in: text)
    }

    private func selectedString() -> String {
        guard !paragraphText.isEmpty else { return "" }
        let range = clampedRange(selectedRange, in: paragraphText)
        guard range.length > 0 else { return "" }
        return (paragraphText as NSString).substring(with: range)
    }

    private func clampedRange(_ range: NSRange, in text: String) -> NSRange {
        let length = (text as NSString).length
        guard range.location != NSNotFound, range.location <= length else {
            return NSRange(location: length, length: 0)
        }
        return NSRange(
            location: range.location,
            length: min(range.length, length - range.location)
        )
    }

    private func makeParagraphAttributedString(fontSize: CGFloat) -> NSAttributedString {
        guard !paragraphText.isEmpty else {
            return NSAttributedString()
        }

        let result = NSMutableAttributedString(string: paragraphText)
        let fullRange = NSRange(location: 0, length: result.length)
        let paragraphStyle = NSMutableParagraphStyle()
        paragraphStyle.lineSpacing = fontSize * 0.34
        paragraphStyle.paragraphSpacing = fontSize * 0.28
        paragraphStyle.lineBreakMode = .byWordWrapping

        let fallbackFont = NSFont.systemFont(ofSize: fontSize)
        result.addAttributes(
            [
                .font: fallbackFont,
                .foregroundColor: Palette.muted,
                .paragraphStyle: paragraphStyle
            ],
            range: fullRange
        )

        let customFont: NSFont?
        if let descriptor = previewCustomFontDescriptor() {
            customFont = CTFontCreateWithFontDescriptor(descriptor, fontSize, nil) as NSFont
        } else {
            customFont = nil
        }
        let importedNSFont = importedFont.map { font in
            font.font(size: fontSize) as NSFont
        }

        var utf16Location = 0
        for character in paragraphText {
            let value = String(character)
            let length = (value as NSString).length
            let range = NSRange(location: utf16Location, length: length)
            utf16Location += length

            if character.isNewline {
                continue
            }
            if value.trimmingCharacters(in: .whitespaces).isEmpty {
                if let customFont {
                    result.addAttribute(.font, value: customFont, range: range)
                } else if let importedNSFont, importedFont?.hasGlyph(for: value) == true {
                    result.addAttribute(.font, value: importedNSFont, range: range)
                }
                continue
            }

            if let customFont, store?.record(for: value) != nil {
                result.addAttributes(
                    [
                        .font: customFont,
                        .foregroundColor: Palette.text
                    ],
                    range: range
                )
            } else if let importedNSFont, importedFont?.hasGlyph(for: value) == true {
                result.addAttributes(
                    [
                        .font: importedNSFont,
                        .foregroundColor: Palette.text
                    ],
                    range: range
                )
            } else {
                result.addAttributes(
                    [
                        .font: fallbackFont,
                        .foregroundColor: Palette.muted,
                        .underlineStyle: NSUnderlineStyle.single.rawValue,
                        .underlineColor: Palette.warning
                    ],
                    range: range
                )
            }
        }
        return result
    }

    private func previewCustomFontDescriptor() -> CTFontDescriptor? {
        if !previewFontNeedsRebuild {
            return previewFontDescriptor
        }
        previewFontNeedsRebuild = false
        guard let store, !store.document.glyphs.isEmpty else {
            previewFontDescriptor = nil
            return nil
        }

        do {
            ensureCorrectionsForStoredGlyphs()
            let fontData = try TrueTypeFontBuilder.makeFontData(
                document: store.document,
                importedGlyphs: [:],
                normalizedGlyphs: correctedGlyphs,
                familyName: "Fluorine Preview"
            )
            let descriptors = CTFontManagerCreateFontDescriptorsFromData(
                fontData.data as CFData
            ) as? [CTFontDescriptor]
            previewFontDescriptor = descriptors?.first
        } catch {
            previewFontDescriptor = nil
        }
        return previewFontDescriptor
    }

    private func beginNextCapture() {
        guard captureController == nil else { return }
        guard store != nil else {
            statusMessage = "数据目录不可用，无法开始书写。"
            refreshStudio(rebuildParagraph: false)
            return
        }
        guard !paragraphText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            statusMessage = "请先按 ⌘O 打开一个文段。"
            refreshStudio(rebuildParagraph: false)
            return
        }

        let missing = missingCharactersInParagraph()
        guard !missing.isEmpty else {
            statusMessage = "文段中没有待录入字符。可选中文字后按 R 重新录入。"
            refreshStudio(rebuildParagraph: false)
            return
        }

        activeQueue = missing
        activeQueueIndex = 0
        activeCaptureIsRerecord = false
        startCapture()
    }

    private func beginRerecordFromSelection() {
        guard captureController == nil else { return }
        let queue = uniqueVisibleCharacters(in: selectedString())
        guard !queue.isEmpty else {
            statusMessage = "请先在段落中用鼠标或 Shift + 方向键选择要重新录入的文字。"
            refreshStudio(rebuildParagraph: false)
            return
        }

        activeQueue = queue
        activeQueueIndex = 0
        activeCaptureIsRerecord = true
        startCapture()
    }

    private func startCapture() {
        guard store != nil, !activeQueue.isEmpty else { return }
        guard AXIsProcessTrusted() else {
            requestAccessibility()
            return
        }
        guard !IsSecureEventInputEnabled() else {
            statusMessage = "系统正在使用安全输入，无法注册 Esc 退出键。未进入书写模式。"
            refreshStudio(rebuildParagraph: false)
            return
        }

        let controller = CaptureController(
            character: activeQueue[activeQueueIndex],
            index: activeQueueIndex,
            total: activeQueue.count
        )
        controller.strokeWidth = strokeWidth
        controller.onStrokeWidthChange = { [weak self] width in
            self?.setStrokeWidth(width)
        }
        controller.previewProvider = { [weak self] size in
            self?.makeParagraphAttributedString(fontSize: size)
        }
        controller.onCommit = { [weak self] strokes, trackpadSize in
            self?.commitCapture(strokes: strokes, trackpadSize: trackpadSize)
        }
        controller.onExit = { [weak self] reason in
            guard let self else { return }
            self.captureController = nil
            self.statusMessage = reason
            self.showMainWindow()
        }
        captureController = controller

        do {
            try controller.start()
            mainWindow?.orderOut(nil)
        } catch {
            captureController = nil
            statusMessage = error.localizedDescription
            refreshStudio(rebuildParagraph: false)
        }
    }

    private func commitCapture(
        strokes: [Stroke],
        trackpadSize: TrackpadSize
    ) -> CaptureController.AdvanceResult? {
        guard let store, activeQueueIndex < activeQueue.count else { return nil }
        let writtenCharacter = activeQueue[activeQueueIndex]

        do {
            try store.save(
                character: writtenCharacter,
                strokes: strokes,
                trackpadSize: trackpadSize
            )
        } catch {
            statusMessage = "保存失败：\(error.localizedDescription)"
            refreshStudio(rebuildParagraph: false)
            return nil
        }

        // Normalize immediately after the glyph is committed. Both the live
        // paragraph preview and final export consume this exact result.
        ensureCorrectionsForStoredGlyphs(forcing: [writtenCharacter])
        previewFontNeedsRebuild = true
        activeQueueIndex += 1

        if activeQueueIndex < activeQueue.count {
            let nextCharacter = activeQueue[activeQueueIndex]
            let message = "“\(writtenCharacter)”已保存并完成自动校正。继续录入“\(nextCharacter)”（\(activeQueueIndex + 1)/\(activeQueue.count)）。"
            statusMessage = message
            refreshStudio(rebuildParagraph: true)
            return CaptureController.AdvanceResult(
                character: nextCharacter,
                index: activeQueueIndex,
                total: activeQueue.count,
                statusMessage: message,
                shouldExitAfterCommit: false
            )
        }

        let message = activeCaptureIsRerecord
            ? "所选文字已重新录入、自动校正并保存。"
            : "文段队列已完成，所有字形均已自动校正并保存。"
        statusMessage = message
        refreshStudio(rebuildParagraph: true)
        return CaptureController.AdvanceResult(
            character: writtenCharacter,
            index: max(0, activeQueue.count - 1),
            total: activeQueue.count,
            statusMessage: message,
            shouldExitAfterCommit: true
        )
    }

    private func importedGlyphsForExport() -> [String: ImportedGlyph] {
        guard let importedFont else { return [:] }
        var charactersToKeep = Set(characters)
        charactersToKeep.formUnion(store?.document.glyphs.keys.map { $0 } ?? [])
        charactersToKeep.formUnion(uniqueVisibleCharacters(in: paragraphText))
        charactersToKeep.insert(" ")

        let supported = importedFont.supportedBMPCharacters()
        if supported.count <= 1024 {
            charactersToKeep.formUnion(supported)
        }

        var result: [String: ImportedGlyph] = [:]
        for character in charactersToKeep {
            if let glyph = importedFont.glyph(for: character) {
                result[character] = glyph
            }
        }
        return result
    }

    private func exportFont() {
        guard let store else {
            statusMessage = "数据目录不可用，无法导出。"
            refreshStudio(rebuildParagraph: false)
            return
        }
        guard !store.document.glyphs.isEmpty || importedFont != nil else {
            statusMessage = "还没有可导出的字形。先录入几个字符，或按 ⌘I 打开半成品 TTF。"
            refreshStudio(rebuildParagraph: false)
            return
        }

        do {
            let outputDirectory = try StrokeStore.defaultExportDirectory()
            let familyName = "Fluorine Hand"
            let expectedFileURL = outputDirectory.appendingPathComponent(
                "Fluorine-Hand.ttf",
                isDirectory: false
            )
            let previousScope = CTFontManagerGetScopeForURL(expectedFileURL as CFURL)
            if previousScope != .none {
                var unregisterError: Unmanaged<CFError>?
                _ = CTFontManagerUnregisterFontsForURL(
                    expectedFileURL as CFURL,
                    previousScope,
                    &unregisterError
                )
            }
            let importedGlyphs = importedGlyphsForExport()
            ensureCorrectionsForStoredGlyphs()

            let result = try TrueTypeFontBuilder.build(
                document: store.document,
                outputDirectory: outputDirectory,
                importedGlyphs: importedGlyphs,
                normalizedGlyphs: correctedGlyphs,
                familyName: familyName
            )

            let descriptors = CTFontManagerCreateFontDescriptorsFromURL(
                result.fileURL as CFURL
            ) as? [CTFontDescriptor]
            guard descriptors?.isEmpty == false else {
                statusMessage = "字体已写出，但 CoreText 无法验证：\(result.fileURL.path)"
                refreshStudio(rebuildParagraph: false)
                return
            }

            var registrationError: Unmanaged<CFError>?
            let registered = CTFontManagerRegisterFontsForURL(
                result.fileURL as CFURL,
                .persistent,
                &registrationError
            )
            if registered {
                statusMessage = "已导出 \(result.glyphCount) 个字形并更新用户字体“\(result.familyName)”。重复导出会覆盖同一文件。位置：\(result.fileURL.path)"
            } else {
                let detail = (registrationError?.takeRetainedValue() as Error?)?
                    .localizedDescription ?? "未知错误"
                statusMessage = "字体已导出到 \(result.fileURL.path)，但自动更新字体失败：\(detail)。若字体册中存在旧版带时间戳字体，请先移除。"
            }
            refreshStudio(rebuildParagraph: false)
        } catch {
            statusMessage = "导出失败：\(error.localizedDescription)"
            refreshStudio(rebuildParagraph: false)
        }
    }

    private func requestAccessibility() {
        waitingForAccessibility = true

        if AXIsProcessTrusted() {
            waitingForAccessibility = false
            statusMessage = "辅助功能权限已就绪。按 Return 开始录入。"
            refreshStudio(rebuildParagraph: false)
            return
        }

        if accessibilityPromptShown {
            statusMessage = "仍检测不到当前 Fluorine 的授权。已打开系统设置；若开关已打开，请移除 Fluorine 后重新添加当前应用。"
            openAccessibilitySettings()
        } else {
            accessibilityPromptShown = true
            statusMessage = "已打开辅助功能授权提示。授权后切回 Fluorine 即可，无需重新打开应用。"
            let options = [
                kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true
            ] as CFDictionary
            _ = AXIsProcessTrustedWithOptions(options)
        }
        refreshStudio(rebuildParagraph: false)
    }

    private func openAccessibilitySettings() {
        guard let url = URL(
            string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
        ) else {
            return
        }
        NSWorkspace.shared.open(url)
    }

    @objc private func applicationDidBecomeActive(_ notification: Notification) {
        guard captureController == nil else { return }
        if AXIsProcessTrusted(), waitingForAccessibility {
            waitingForAccessibility = false
            statusMessage = "辅助功能权限已就绪。按 Return 开始录入。"
        }
        refreshStudio(rebuildParagraph: false)
    }
}
