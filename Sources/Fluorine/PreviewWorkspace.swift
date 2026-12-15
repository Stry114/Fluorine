import AppKit
import FluorineCore
import Foundation

enum StudioAction {
    case openText
    case openFont
    case nextMissing
    case rerecordSelection
    case exportFont
    case selectionChanged(NSRange)
    case strokeWidthChanged(Int)
}

enum StudioTargetMode {
    case nextMissing
    case rerecord
}

struct StudioState {
    var paragraphName: String
    var paragraphText: String
    var missingCharacters: [String]
    var targetCharacter: String?
    var targetMode: StudioTargetMode?
    var statusMessage: String
    var recordedCount: Int
    var importedFontName: String?
    var selectionText: String
    var strokeWidth: Int
}

final class ParagraphTextView: NSTextView {
    var onRerecord: (() -> Void)?
    var onNextMissing: (() -> Void)?

    override func keyDown(with event: NSEvent) {
        let modifiers = event.modifierFlags.intersection([.command, .control, .option])
        if modifiers.isEmpty {
            switch event.keyCode {
            case 15: // R
                onRerecord?()
                return
            case 36, 76: // Return / keypad enter
                if selectedRange().length > 0 {
                    onRerecord?()
                } else {
                    onNextMissing?()
                }
                return
            default:
                break
            }
        }
        super.keyDown(with: event)
    }
}

final class StudioView: NSView, NSTextViewDelegate {
    var onAction: ((StudioAction) -> Void)?

    private(set) var state = StudioState(
        paragraphName: "尚未打开文段",
        paragraphText: "",
        missingCharacters: [],
        targetCharacter: nil,
        targetMode: nil,
        statusMessage: "",
        recordedCount: 0,
        importedFontName: nil,
        selectionText: "",
        strokeWidth: 44
    )

    let paragraphTextView = ParagraphTextView()
    private let scrollView = NSScrollView()
    private let openTextButton = NSButton()
    private let openFontButton = NSButton()
    private let nextButton = NSButton()
    private let rerecordButton = NSButton()
    private let exportButton = NSButton()
    private let strokeSlider = NSSlider()
    private var isUpdatingParagraph = false

    override var isOpaque: Bool { true }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        configureViews()
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        configureViews()
    }

    deinit {
        paragraphTextView.delegate = nil
    }

    func update(
        state: StudioState,
        attributedParagraph: NSAttributedString?,
        rebuildParagraph: Bool
    ) {
        self.state = state
        nextButton.isEnabled = !state.missingCharacters.isEmpty
        rerecordButton.isEnabled = !state.selectionText.isEmpty
        exportButton.isEnabled = state.recordedCount > 0 || state.importedFontName != nil
        strokeSlider.doubleValue = Double(state.strokeWidth)

        if rebuildParagraph {
            isUpdatingParagraph = true
            let previousSelection = paragraphTextView.selectedRange()
            paragraphTextView.textStorage?.setAttributedString(
                attributedParagraph ?? NSAttributedString()
            )
            let length = paragraphTextView.string.utf16.count
            if previousSelection.location != NSNotFound,
               previousSelection.location <= length,
               previousSelection.location + previousSelection.length <= length {
                paragraphTextView.setSelectedRange(previousSelection)
            } else {
                paragraphTextView.setSelectedRange(NSRange(location: 0, length: 0))
            }
            paragraphTextView.scrollRangeToVisible(NSRange(location: 0, length: 0))
            isUpdatingParagraph = false
        }

        needsDisplay = true
    }

    override func layout() {
        super.layout()

        let margin: CGFloat = 44
        let contentBottom: CGFloat = 104
        let contentHeight = max(300, bounds.height - contentBottom - 76)
        let sidebarWidth: CGFloat = 300
        let scrollX = margin + sidebarWidth + 24
        let scrollWidth = max(300, bounds.width - scrollX - margin)
        scrollView.frame = NSRect(
            x: scrollX,
            y: contentBottom,
            width: scrollWidth,
            height: contentHeight
        )
        let sidebarRect = NSRect(
            x: margin,
            y: contentBottom,
            width: sidebarWidth,
            height: contentHeight
        )
        strokeSlider.frame = NSRect(
            x: sidebarRect.minX + 20,
            y: sidebarRect.minY + 50,
            width: sidebarRect.width - 40,
            height: 24
        )

        let buttonY: CGFloat = 46
        let buttonHeight: CGFloat = 30
        var buttonX = margin
        for (button, width) in [
            (openTextButton, CGFloat(148)),
            (openFontButton, CGFloat(148)),
            (nextButton, CGFloat(176)),
            (rerecordButton, CGFloat(148)),
            (exportButton, CGFloat(178))
        ] {
            button.frame = NSRect(x: buttonX, y: buttonY, width: width, height: buttonHeight)
            buttonX += width + 10
        }

        paragraphTextView.frame = scrollView.contentView.bounds
    }

    override func draw(_ dirtyRect: NSRect) {
        Palette.background.setFill()
        bounds.fill()

        drawHeader()

        let margin: CGFloat = 44
        let contentBottom: CGFloat = 104
        let contentHeight = max(300, bounds.height - contentBottom - 76)
        let sidebarRect = NSRect(
            x: margin,
            y: contentBottom,
            width: 300,
            height: contentHeight
        )
        drawSidebar(in: sidebarRect)

        if state.paragraphText.isEmpty {
            drawText(
                "按 ⌘O 打开一个文段文件（.txt / .md）",
                in: NSRect(
                    x: scrollView.frame.minX + 30,
                    y: scrollView.frame.midY - 18,
                    width: scrollView.frame.width - 60,
                    height: 36
                ),
                font: .systemFont(ofSize: 20, weight: .semibold),
                color: Palette.muted,
                alignment: .center
            )
        }

        if !state.statusMessage.isEmpty {
            drawText(
                state.statusMessage,
                in: NSRect(x: 44, y: 15, width: bounds.width - 88, height: 22),
                font: .monospacedSystemFont(ofSize: 11, weight: .medium),
                color: Palette.accent
            )
        }
    }

    func textViewDidChangeSelection(_ notification: Notification) {
        guard !isUpdatingParagraph else { return }
        onAction?(.selectionChanged(paragraphTextView.selectedRange()))
    }

    @objc private func openTextAction(_ sender: Any?) {
        onAction?(.openText)
    }

    @objc private func openFontAction(_ sender: Any?) {
        onAction?(.openFont)
    }

    @objc private func nextAction(_ sender: Any?) {
        onAction?(.nextMissing)
    }

    @objc private func rerecordAction(_ sender: Any?) {
        onAction?(.rerecordSelection)
    }

    @objc private func exportAction(_ sender: Any?) {
        onAction?(.exportFont)
    }

    @objc private func strokeWidthAction(_ sender: NSSlider) {
        onAction?(.strokeWidthChanged(Int(sender.doubleValue.rounded())))
    }

    private func configureViews() {
        wantsLayer = true
        appearance = NSAppearance(named: .darkAqua)

        scrollView.drawsBackground = true
        scrollView.backgroundColor = Palette.panel
        scrollView.borderType = .noBorder
        scrollView.hasVerticalScroller = true
        scrollView.autohidesScrollers = true
        scrollView.scrollerStyle = .overlay
        scrollView.wantsLayer = true
        scrollView.layer?.cornerRadius = 18
        scrollView.layer?.masksToBounds = true
        scrollView.layer?.borderWidth = 1
        scrollView.layer?.borderColor = Palette.padBorder.withAlphaComponent(0.7).cgColor
        scrollView.autoresizingMask = [.width, .height]

        paragraphTextView.isEditable = false
        paragraphTextView.isSelectable = true
        paragraphTextView.isRichText = false
        paragraphTextView.drawsBackground = false
        paragraphTextView.textContainerInset = NSSize(width: 28, height: 26)
        paragraphTextView.isVerticallyResizable = true
        paragraphTextView.isHorizontallyResizable = false
        paragraphTextView.autoresizingMask = [.width]
        paragraphTextView.textContainer?.widthTracksTextView = true
        paragraphTextView.textContainer?.containerSize = NSSize(
            width: 0,
            height: CGFloat.greatestFiniteMagnitude
        )
        paragraphTextView.usesFontPanel = false
        paragraphTextView.usesFindBar = false
        paragraphTextView.allowsUndo = false
        paragraphTextView.insertionPointColor = Palette.accent
        paragraphTextView.selectedTextAttributes = [
            .backgroundColor: Palette.accent.withAlphaComponent(0.28),
            .foregroundColor: Palette.text
        ]
        paragraphTextView.delegate = self
        paragraphTextView.onRerecord = { [weak self] in
            self?.onAction?(.rerecordSelection)
        }
        paragraphTextView.onNextMissing = { [weak self] in
            self?.onAction?(.nextMissing)
        }

        scrollView.documentView = paragraphTextView
        addSubview(scrollView)

        configure(
            openTextButton,
            title: "打开文段 ⌘O",
            action: #selector(openTextAction(_:))
        )
        configure(
            openFontButton,
            title: "打开 TTF ⌘I",
            action: #selector(openFontAction(_:))
        )
        configure(
            nextButton,
            title: "录入下一个 Return",
            action: #selector(nextAction(_:))
        )
        configure(
            rerecordButton,
            title: "重录所选 R",
            action: #selector(rerecordAction(_:))
        )
        configure(
            exportButton,
            title: "导出/更新字体 ⌘E",
            action: #selector(exportAction(_:))
        )

        strokeSlider.minValue = 20
        strokeSlider.maxValue = 100
        strokeSlider.doubleValue = 44
        strokeSlider.isContinuous = false
        strokeSlider.controlSize = .small
        strokeSlider.target = self
        strokeSlider.action = #selector(strokeWidthAction(_:))
        addSubview(strokeSlider)
    }

    private func configure(
        _ button: NSButton,
        title: String,
        action: Selector
    ) {
        button.title = title
        button.target = self
        button.action = action
        button.bezelStyle = .rounded
        button.controlSize = .large
        button.font = .monospacedSystemFont(ofSize: 12, weight: .semibold)
        button.contentTintColor = Palette.text
        addSubview(button)
    }

    private func drawHeader() {
        let width = bounds.width
        let height = bounds.height

        drawText(
            "FLUORINE",
            in: NSRect(x: 44, y: height - 70, width: 220, height: 36),
            font: .monospacedSystemFont(ofSize: 26, weight: .bold),
            color: Palette.text
        )
        drawText(
            "段落预览与按序录入",
            in: NSRect(x: 218, y: height - 67, width: 280, height: 28),
            font: .monospacedSystemFont(ofSize: 12, weight: .semibold),
            color: Palette.muted
        )

        var summary = [
            "待录入 \(state.missingCharacters.count)",
            "已录入 \(state.recordedCount)"
        ].joined(separator: "  ·  ")
        if let importedFontName = state.importedFontName {
            summary += "  ·  底稿 \(importedFontName)"
        }
        drawText(
            summary,
            in: NSRect(x: width - 500, y: height - 67, width: 456, height: 28),
            font: .monospacedSystemFont(ofSize: 12, weight: .semibold),
            color: Palette.accent,
            alignment: .right
        )
    }

    private func drawSidebar(in rect: NSRect) {
        drawPanelBackground(rect)
        drawText(
            "当前目标",
            in: NSRect(x: rect.minX + 22, y: rect.maxY - 38, width: 120, height: 20),
            font: .monospacedSystemFont(ofSize: 11, weight: .bold),
            color: Palette.muted
        )

        let glyphRect = NSRect(
            x: rect.minX + 20,
            y: rect.maxY - 232,
            width: rect.width - 40,
            height: 174
        )
        let targetText = state.targetCharacter ?? "✓"
        drawText(
            targetText,
            in: glyphRect,
            font: .systemFont(ofSize: 118, weight: .semibold),
            color: state.targetCharacter == nil ? Palette.accent : Palette.text,
            alignment: .center
        )

        let modeText: String
        switch state.targetMode {
        case .nextMissing:
            modeText = "文段中下一个未录入字符"
        case .rerecord:
            modeText = "重新录入选区中的字符"
        case .none:
            modeText = state.paragraphText.isEmpty ? "等待打开文段" : "文段中已没有缺失字符"
        }
        drawText(
            modeText,
            in: NSRect(
                x: rect.minX + 18,
                y: rect.maxY - 268,
                width: rect.width - 36,
                height: 24
            ),
            font: .monospacedSystemFont(ofSize: 12, weight: .semibold),
            color: Palette.accent,
            alignment: .center
        )

        let queueTitle: String
        if !state.selectionText.isEmpty {
            queueTitle = "选区：\(state.selectionText)"
        } else {
            queueTitle = "待录入顺序"
        }
        drawText(
            queueTitle,
            in: NSRect(
                x: rect.minX + 20,
                y: rect.maxY - 318,
                width: rect.width - 40,
                height: 40
            ),
            font: .monospacedSystemFont(ofSize: 11, weight: .bold),
            color: Palette.muted
        )

        let queueText = state.missingCharacters.isEmpty
            ? "—"
            : state.missingCharacters.joined(separator: "  ")
        drawWrappedText(
            queueText,
            in: NSRect(
                x: rect.minX + 20,
                y: rect.minY + 116,
                width: rect.width - 40,
                height: max(36, rect.height - 454)
            ),
            font: .systemFont(ofSize: 18, weight: .medium),
            color: Palette.text,
            lineSpacing: 7
        )

        drawText(
            "笔画粗细：\(state.strokeWidth) / 1000 em",
            in: NSRect(
                x: rect.minX + 20,
                y: rect.minY + 78,
                width: rect.width - 40,
                height: 20
            ),
            font: .monospacedSystemFont(ofSize: 11, weight: .semibold),
            color: Palette.text
        )
        drawText(
            "文段：\(state.paragraphName)",
            in: NSRect(
                x: rect.minX + 20,
                y: rect.minY + 29,
                width: rect.width - 40,
                height: 20
            ),
            font: .monospacedSystemFont(ofSize: 10, weight: .medium),
            color: Palette.muted
        )
        drawText(
            "下划线 = 未录入  ·  已录入字形实时校正",
            in: NSRect(
                x: rect.minX + 20,
                y: rect.minY + 10,
                width: rect.width - 40,
                height: 20
            ),
            font: .monospacedSystemFont(ofSize: 10, weight: .semibold),
            color: Palette.warning
        )
    }
}

func drawWrappedText(
    _ text: String,
    in rect: NSRect,
    font: NSFont,
    color: NSColor,
    lineSpacing: CGFloat
) {
    let style = NSMutableParagraphStyle()
    style.lineBreakMode = .byCharWrapping
    style.lineSpacing = lineSpacing
    let attributes: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: color,
        .paragraphStyle: style
    ]
    (text as NSString).draw(
        with: rect,
        options: [.usesLineFragmentOrigin, .truncatesLastVisibleLine],
        attributes: attributes,
        context: nil
    )
}
