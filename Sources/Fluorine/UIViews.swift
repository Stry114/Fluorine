import AppKit
import CoreText
import FluorineCore
import Foundation

enum MainCommand {
    case start
    case previous
    case next
    case requestAccessibility
    case exportFont
    case quit
}

struct MainViewState {
    var character: String
    var index: Int
    var total: Int
    var capturedCount: Int
    var strokes: [Stroke]
    var trackpadSize: TrackpadSize
    var accessibilityTrusted: Bool
    var statusMessage: String
    var hasExport: Bool
}

final class MainView: NSView {
    var state = MainViewState(
        character: "A",
        index: 0,
        total: 1,
        capturedCount: 0,
        strokes: [],
        trackpadSize: .fallback,
        accessibilityTrusted: false,
        statusMessage: "",
        hasExport: false
    ) {
        didSet { needsDisplay = true }
    }

    var onCommand: ((MainCommand) -> Void)?

    override var acceptsFirstResponder: Bool { true }
    override var isOpaque: Bool { true }

    override func keyDown(with event: NSEvent) {
        let modifiers = event.modifierFlags.intersection([.command, .control, .option])

        if modifiers == [.command] {
            switch event.keyCode {
            case 14:
                onCommand?(.exportFont)
            case 12:
                onCommand?(.quit)
            default:
                super.keyDown(with: event)
            }
            return
        }
        guard modifiers.isEmpty else {
            super.keyDown(with: event)
            return
        }

        switch event.keyCode {
        case 36, 76:
            onCommand?(.start)
        case 123:
            onCommand?(.previous)
        case 124:
            onCommand?(.next)
        case 0:
            onCommand?(.requestAccessibility)
        default:
            super.keyDown(with: event)
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        Palette.background.setFill()
        bounds.fill()

        let width = bounds.width
        let height = bounds.height
        drawHeader(width: width, height: height)

        let panelHeight = max(260, height - 300)
        let targetPanel = NSRect(x: 56, y: 180, width: 300, height: panelHeight)
        let previewPanel = NSRect(
            x: 380,
            y: 180,
            width: max(300, width - 436),
            height: panelHeight
        )

        drawTargetPanel(in: targetPanel)
        drawPreviewPanel(in: previewPanel)
        drawFooter(width: width)
    }

    private func drawHeader(width: CGFloat, height: CGFloat) {
        drawText(
            "FLUORINE",
            in: NSRect(x: 56, y: height - 88, width: 260, height: 44),
            font: .monospacedSystemFont(ofSize: 30, weight: .bold),
            color: Palette.text
        )
        drawText(
            "Trackpad handwriting studio",
            in: NSRect(x: 238, y: height - 90, width: 320, height: 38),
            font: .monospacedSystemFont(ofSize: 13, weight: .medium),
            color: Palette.muted
        )
        drawText(
            String(format: "%02d / %02d  ·  %d 个字符已保存",
                   state.index + 1, state.total, state.capturedCount),
            in: NSRect(x: width - 390, y: height - 88, width: 334, height: 40),
            font: .monospacedSystemFont(ofSize: 14, weight: .semibold),
            color: Palette.accent,
            alignment: .right
        )
    }

    private func drawTargetPanel(in rect: NSRect) {
        drawPanelBackground(rect)
        drawText(
            "当前字符",
            in: NSRect(x: rect.minX + 22, y: rect.maxY - 42, width: 160, height: 24),
            font: .monospacedSystemFont(ofSize: 12, weight: .bold),
            color: Palette.muted
        )
        drawText(
            state.character,
            in: NSRect(
                x: rect.minX + 20,
                y: rect.minY + 58,
                width: rect.width - 40,
                height: rect.height - 110
            ),
            font: .systemFont(ofSize: 148, weight: .semibold),
            color: Palette.text,
            alignment: .center
        )

        let localStatus = state.strokes.isEmpty
            ? "尚未采集"
            : "\(state.strokes.count) 笔 · 按 Return 重写"
        drawText(
            localStatus,
            in: NSRect(x: rect.minX + 20, y: rect.minY + 20, width: rect.width - 40, height: 24),
            font: .monospacedSystemFont(ofSize: 12, weight: .medium),
            color: state.strokes.isEmpty ? Palette.muted : Palette.accent,
            alignment: .center
        )
    }

    private func drawPreviewPanel(in rect: NSRect) {
        drawPanelBackground(rect)
        drawText(
            "已保存笔迹",
            in: NSRect(x: rect.minX + 22, y: rect.maxY - 42, width: 180, height: 24),
            font: .monospacedSystemFont(ofSize: 12, weight: .bold),
            color: Palette.muted
        )
        let previewRect = rect.insetBy(dx: 34, dy: 48)
        drawTrackpadPreview(
            in: previewRect,
            strokes: state.strokes,
            trackpadSize: state.trackpadSize,
            drawsGuide: true,
            lineWidth: max(4, previewRect.height * 0.018)
        )
    }

    private func drawFooter(width: CGFloat) {
        let statusColor = state.accessibilityTrusted ? Palette.accent : Palette.warning
        let statusText: String
        if !state.accessibilityTrusted {
            statusText = "尚未授予辅助功能权限。按 A 打开授权页面；授权后回到本窗口按 Return。"
        } else if state.statusMessage.isEmpty {
            statusText = "辅助功能权限正常。按 Return 进入书写模式。"
        } else {
            statusText = state.statusMessage
        }

        drawText(
            statusText,
            in: NSRect(x: 56, y: 136, width: width - 112, height: 28),
            font: .monospacedSystemFont(ofSize: 13, weight: .semibold),
            color: statusColor
        )
        drawText(
            "Return 开始书写    ← / → 切换字符    A 请求辅助功能权限    ⌘E 导出 TTF    ⌘Q 退出",
            in: NSRect(x: 56, y: 92, width: width - 112, height: 26),
            font: .monospacedSystemFont(ofSize: 13, weight: .medium),
            color: Palette.text
        )
        drawText(
            "导出时自动校正大小、基线、光学重心与间距 · 书写中 Delete 撤销一笔 · Esc 立即退出并恢复触摸板",
            in: NSRect(x: 56, y: 58, width: width - 112, height: 26),
            font: .monospacedSystemFont(ofSize: 12, weight: .medium),
            color: Palette.muted
        )
    }
}

struct OverlayViewState {
    var character: String
    var index: Int
    var total: Int
    var strokes: [Stroke]
    var trackpadSize: TrackpadSize
    var statusMessage: String
    var previewText: NSAttributedString?
    var strokeWidth: Int
}

final class OverlayView: NSView {
    enum InputCommand {
        case begin(TrackpadPoint, TrackpadSize)
        case append(TrackpadPoint)
        case end(TrackpadPoint)
        case cancelStroke
        case commit
        case undo
        case adjustStrokeWidth(Int)
        case exit
    }

    var state = OverlayViewState(
        character: "A",
        index: 0,
        total: 1,
        strokes: [],
        trackpadSize: .fallback,
        statusMessage: "",
        previewText: nil,
        strokeWidth: 28
    ) {
        didSet { needsDisplay = true }
    }

    var onInput: ((InputCommand) -> Void)?

    private var trackedIdentity: AnyObject?
    private var activeStroke = false
    private var blockedUntilAllTouchesEnd = false

    override var acceptsFirstResponder: Bool { true }
    override var isOpaque: Bool { true }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        allowedTouchTypes = [.indirect]
        wantsRestingTouches = false
    }

    required init?(coder: NSCoder) {
        super.init(coder: coder)
        allowedTouchTypes = [.indirect]
        wantsRestingTouches = false
    }

    override func keyDown(with event: NSEvent) {
        guard !event.isARepeat || event.keyCode == 51 || event.keyCode == 117 else {
            return
        }
        switch event.keyCode {
        case 53:
            onInput?(.exit)
        case 36, 76:
            onInput?(.commit)
        case 51, 117:
            onInput?(.undo)
        case 33:
            onInput?(.adjustStrokeWidth(-4))
        case 30:
            onInput?(.adjustStrokeWidth(4))
        default:
            super.keyDown(with: event)
        }
    }

    override func draw(_ dirtyRect: NSRect) {
        Palette.background.setFill()
        bounds.fill()

        drawHeader()
        drawParagraphPreview()
        drawPad()
        drawInstructions()
    }

    override func touchesBegan(with event: NSEvent) {
        let touching = event.touches(matching: .touching, in: self)
        if touching.count > 1 {
            if activeStroke {
                onInput?(.cancelStroke)
            }
            trackedIdentity = nil
            activeStroke = false
            blockedUntilAllTouchesEnd = true
            state.statusMessage = "检测到多指：本笔已取消。抬起所有手指后继续。"
            return
        }

        guard !blockedUntilAllTouchesEnd,
              !activeStroke,
              let touch = touching.first else {
            return
        }

        trackedIdentity = touch.identity as AnyObject
        activeStroke = true
        let size = TrackpadSize(
            width: Double(touch.deviceSize.width),
            height: Double(touch.deviceSize.height)
        )
        onInput?(.begin(point(from: touch, time: event.timestamp), size))
    }

    override func touchesMoved(with event: NSEvent) {
        guard !blockedUntilAllTouchesEnd,
              activeStroke,
              let touch = trackedTouch(in: event.touches(matching: .touching, in: self)) else {
            return
        }
        onInput?(.append(point(from: touch, time: event.timestamp)))
    }

    override func touchesEnded(with event: NSEvent) {
        finishTouches(in: event)
    }

    override func touchesCancelled(with event: NSEvent) {
        if activeStroke {
            onInput?(.cancelStroke)
        }
        trackedIdentity = nil
        activeStroke = false
        let remaining = event.touches(matching: .touching, in: self)
        if remaining.isEmpty {
            blockedUntilAllTouchesEnd = false
        }
    }

    private func finishTouches(in event: NSEvent) {
        var endedTouches = event.touches(matching: .ended, in: self)
        endedTouches.formUnion(event.touches(matching: .cancelled, in: self))

        if activeStroke, let touch = trackedTouch(in: endedTouches) {
            onInput?(.end(point(from: touch, time: event.timestamp)))
            trackedIdentity = nil
            activeStroke = false
        }

        let remaining = event.touches(matching: .touching, in: self)
        if remaining.isEmpty {
            blockedUntilAllTouchesEnd = false
            if activeStroke {
                onInput?(.cancelStroke)
                trackedIdentity = nil
                activeStroke = false
            }
        }
    }

    private func trackedTouch(in touches: Set<NSTouch>) -> NSTouch? {
        guard let trackedIdentity else { return nil }
        return touches.first { touch in
            trackedIdentity.isEqual(touch.identity as AnyObject)
        }
    }

    private func point(from touch: NSTouch, time: TimeInterval) -> TrackpadPoint {
        TrackpadPoint(
            x: min(1, max(0, Double(touch.normalizedPosition.x))),
            y: min(1, max(0, Double(touch.normalizedPosition.y))),
            time: time
        )
    }

    private func drawHeader() {
        let width = bounds.width
        let height = bounds.height

        drawText(
            "FLUORINE  /  CAPTURE",
            in: NSRect(x: 44, y: height - 64, width: 340, height: 28),
            font: .monospacedSystemFont(ofSize: 15, weight: .bold),
            color: Palette.accent
        )
        drawText(
            "\(state.character)   \(String(format: "%02d / %02d", state.index + 1, state.total))",
            in: NSRect(x: 44, y: height - 122, width: 520, height: 56),
            font: .systemFont(ofSize: 42, weight: .semibold),
            color: Palette.text
        )

        let exitRect = NSRect(x: width - 304, y: height - 106, width: 260, height: 58)
        Palette.exitFill.setFill()
        NSBezierPath(roundedRect: exitRect, xRadius: 16, yRadius: 16).fill()
        Palette.exitStroke.setStroke()
        let exitPath = NSBezierPath(roundedRect: exitRect, xRadius: 16, yRadius: 16)
        exitPath.lineWidth = 2
        exitPath.stroke()
        drawText(
            "Esc  退出并恢复触摸板",
            in: NSRect(x: exitRect.minX + 12, y: exitRect.minY + 15, width: exitRect.width - 24, height: 28),
            font: .monospacedSystemFont(ofSize: 16, weight: .bold),
            color: Palette.exitStroke,
            alignment: .center
        )
    }

    private func drawPad() {
        let width = bounds.width
        let height = bounds.height
        let previewHeight = max(84, min(132, height * 0.14))
        let previewBottom = 76 + previewHeight + 18
        let available = NSRect(
            x: width * 0.12,
            y: previewBottom,
            width: width * 0.76,
            height: max(220, height - 150 - previewBottom)
        )

        drawTrackpadPreview(
            in: available,
            strokes: state.strokes,
            trackpadSize: state.trackpadSize,
            drawsGuide: true,
            lineWidth: max(
                3,
                min(36, available.height * 0.001125 * CGFloat(state.strokeWidth))
            )
        )

        guard state.strokes.isEmpty else { return }
        drawText(
            "单指在 MacBook 触摸板上书写",
            in: NSRect(
                x: available.midX - 240,
                y: available.midY - 18,
                width: 480,
                height: 38
            ),
            font: .systemFont(ofSize: 22, weight: .semibold),
            color: Palette.muted,
            alignment: .center
        )
    }

    private func drawParagraphPreview() {
        let width = bounds.width
        let height = bounds.height
        let previewHeight = max(84, min(132, height * 0.14))
        let rect = NSRect(
            x: width * 0.10,
            y: 76,
            width: width * 0.80,
            height: previewHeight
        )
        drawPanelBackground(rect)
        drawText(
            "段落实排预览",
            in: NSRect(x: rect.minX + 18, y: rect.maxY - 27, width: 180, height: 18),
            font: .monospacedSystemFont(ofSize: 10, weight: .bold),
            color: Palette.muted
        )

        guard let preview = state.previewText, preview.length > 0 else {
            drawText(
                "打开文段后，这里会实时显示最终排版效果",
                in: NSRect(
                    x: rect.minX + 16,
                    y: rect.minY + 14,
                    width: rect.width - 32,
                    height: 26
                ),
                font: .systemFont(ofSize: 14, weight: .medium),
                color: Palette.muted
            )
            return
        }

        guard let context = NSGraphicsContext.current?.cgContext else { return }
        let contentRect = NSRect(
            x: rect.minX + 18,
            y: rect.minY + 10,
            width: rect.width - 36,
            height: rect.height - 38
        )
        context.saveGState()
        context.clip(to: contentRect)
        let framesetter = CTFramesetterCreateWithAttributedString(
            preview as CFAttributedString
        )
        let framePath = CGPath(rect: contentRect, transform: nil)
        let frame = CTFramesetterCreateFrame(
            framesetter,
            CFRange(location: 0, length: 0),
            framePath,
            nil
        )
        CTFrameDraw(frame, context)
        context.restoreGState()
    }

    private func drawInstructions() {
        let width = bounds.width
        let status = state.statusMessage.isEmpty
            ? "单指书写  ·  Return 确认、自动校正并下一字  ·  Delete 撤销一笔  ·  Esc 退出"
            : state.statusMessage
        drawText(
            status,
            in: NSRect(x: 44, y: 66, width: width - 88, height: 28),
            font: .monospacedSystemFont(ofSize: 15, weight: .semibold),
            color: state.statusMessage.isEmpty ? Palette.text : Palette.warning,
            alignment: .center
        )
        drawText(
            "笔画粗细 \(state.strokeWidth)  ·  [ 变细  ·  ] 变粗  ·  输入过滤不拦截键盘",
            in: NSRect(x: 44, y: 34, width: width - 88, height: 22),
            font: .monospacedSystemFont(ofSize: 12, weight: .medium),
            color: Palette.muted,
            alignment: .center
        )
    }
}

enum Palette {
    static let background = NSColor(calibratedRed: 0.035, green: 0.055, blue: 0.078, alpha: 1)
    static let panel = NSColor(calibratedRed: 0.070, green: 0.095, blue: 0.125, alpha: 1)
    static let pad = NSColor(calibratedRed: 0.052, green: 0.072, blue: 0.096, alpha: 1)
    static let padBorder = NSColor(calibratedRed: 0.20, green: 0.28, blue: 0.35, alpha: 1)
    static let text = NSColor(calibratedRed: 0.92, green: 0.95, blue: 0.97, alpha: 1)
    static let muted = NSColor(calibratedRed: 0.48, green: 0.57, blue: 0.64, alpha: 1)
    static let accent = NSColor(calibratedRed: 0.22, green: 0.84, blue: 0.70, alpha: 1)
    static let warning = NSColor(calibratedRed: 1.0, green: 0.72, blue: 0.25, alpha: 1)
    static let exitStroke = NSColor(calibratedRed: 1.0, green: 0.42, blue: 0.38, alpha: 1)
    static let exitFill = NSColor(calibratedRed: 0.25, green: 0.07, blue: 0.07, alpha: 1)
}

func drawPanelBackground(_ rect: NSRect) {
    Palette.panel.setFill()
    NSBezierPath(roundedRect: rect, xRadius: 20, yRadius: 20).fill()
    Palette.padBorder.withAlphaComponent(0.65).setStroke()
    let border = NSBezierPath(roundedRect: rect.insetBy(dx: 0.5, dy: 0.5), xRadius: 20, yRadius: 20)
    border.lineWidth = 1
    border.stroke()
}

func drawText(
    _ text: String,
    in rect: NSRect,
    font: NSFont,
    color: NSColor,
    alignment: NSTextAlignment = .left
) {
    let style = NSMutableParagraphStyle()
    style.alignment = alignment
    style.lineBreakMode = .byTruncatingTail
    let attributes: [NSAttributedString.Key: Any] = [
        .font: font,
        .foregroundColor: color,
        .paragraphStyle: style
    ]
    (text as NSString).draw(in: rect, withAttributes: attributes)
}

private func drawTrackpadPreview(
    in container: NSRect,
    strokes: [Stroke],
    trackpadSize: TrackpadSize,
    drawsGuide: Bool,
    lineWidth: CGFloat
) {
    let aspect = CGFloat(max(0.5, trackpadSize.width / max(1, trackpadSize.height)))
    var padRect: NSRect
    if container.width / container.height > aspect {
        let width = container.height * aspect
        padRect = NSRect(
            x: container.midX - width / 2,
            y: container.minY,
            width: width,
            height: container.height
        )
    } else {
        let height = container.width / aspect
        padRect = NSRect(
            x: container.minX,
            y: container.midY - height / 2,
            width: container.width,
            height: height
        )
    }

    Palette.pad.setFill()
    NSBezierPath(roundedRect: padRect, xRadius: 26, yRadius: 26).fill()

    Palette.padBorder.setStroke()
    let border = NSBezierPath(roundedRect: padRect.insetBy(dx: 1, dy: 1), xRadius: 26, yRadius: 26)
    border.lineWidth = 2
    border.stroke()

    if drawsGuide {
        let guide = WritingGuide.square(for: trackpadSize)
        let guideRect = NSRect(
            x: padRect.minX + CGFloat(guide.x) * padRect.width,
            y: padRect.minY + CGFloat(guide.y) * padRect.height,
            width: CGFloat(guide.width) * padRect.width,
            height: CGFloat(guide.height) * padRect.height
        )
        let guidePath = NSBezierPath(roundedRect: guideRect, xRadius: 12, yRadius: 12)
        guidePath.setLineDash([8, 7], count: 2, phase: 0)
        Palette.padBorder.withAlphaComponent(0.8).setStroke()
        guidePath.lineWidth = 1.5
        guidePath.stroke()
    }

    for stroke in strokes {
        guard let first = stroke.points.first else { continue }
        let path = NSBezierPath()
        path.move(to: padPoint(first, in: padRect))
        for point in stroke.points.dropFirst() {
            path.line(to: padPoint(point, in: padRect))
        }
        if stroke.points.count == 1 {
            let center = padPoint(first, in: padRect)
            let radius = lineWidth / 2
            NSBezierPath(
                ovalIn: NSRect(
                    x: center.x - radius,
                    y: center.y - radius,
                    width: lineWidth,
                    height: lineWidth
                )
            ).fill()
        } else {
            path.lineWidth = lineWidth
            path.lineCapStyle = .round
            path.lineJoinStyle = .round
            Palette.accent.setStroke()
            path.stroke()
        }
    }
}

private func padPoint(_ point: TrackpadPoint, in rect: NSRect) -> NSPoint {
    NSPoint(
        x: rect.minX + CGFloat(point.x) * rect.width,
        y: rect.minY + CGFloat(point.y) * rect.height
    )
}
