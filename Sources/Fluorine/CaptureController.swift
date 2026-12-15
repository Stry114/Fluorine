import AppKit
import Carbon.HIToolbox
import CoreGraphics
import FluorineCore
import Foundation

final class CaptureController {
    struct AdvanceResult {
        var character: String
        var index: Int
        var total: Int
        var statusMessage: String
        var shouldExitAfterCommit: Bool
    }

    enum StartError: LocalizedError {
        case escapeHotKeyUnavailable
        case inputGuard(Error)

        var errorDescription: String? {
            switch self {
            case .escapeHotKeyUnavailable:
                return "无法注册全局 Esc 快捷键，或系统正处于安全输入状态。未进入书写模式。"
            case .inputGuard(let error):
                return error.localizedDescription
            }
        }
    }

    var onCommit: (([Stroke], TrackpadSize) -> AdvanceResult?)?
    var onExit: ((String) -> Void)?
    var previewProvider: ((CGFloat) -> NSAttributedString?)?
    var onStrokeWidthChange: ((Int) -> Void)?
    var strokeWidth = 28

    private(set) var isActive = false

    private var character: String
    private var index: Int
    private var total: Int
    private var strokes: [Stroke] = []
    private var currentStroke: Stroke?
    private var trackpadSize = TrackpadSize.fallback
    private var statusMessage = ""

    private var overlayWindow: OverlayWindow?
    private var overlayView: OverlayView?
    private var inputGuard: InputGuard?
    private var escapeHotKey: EscapeHotKey?
    private var processActivity: NSObjectProtocol?
    private var notificationObservers: [NSObjectProtocol] = []
    private var secureInputTimer: Timer?

    init(character: String, index: Int, total: Int) {
        self.character = character
        self.index = index
        self.total = total
    }

    func start() throws {
        guard !isActive else { return }

        guard !IsSecureEventInputEnabled() else {
            throw StartError.escapeHotKeyUnavailable
        }

        let hotKey = EscapeHotKey()
        hotKey.onPress = { [weak self] in
            DispatchQueue.main.async {
                self?.exit(reason: "已按 Esc 退出书写模式，触摸板已恢复。")
            }
        }
        guard hotKey.register() else {
            throw StartError.escapeHotKeyUnavailable
        }

        escapeHotKey = hotKey
        isActive = true

        do {
            try showOverlay()
            let guardController = InputGuard()
            guardController.onFailSafe = { [weak self] reason in
                self?.exit(reason: reason)
            }
            try guardController.start()
            inputGuard = guardController
        } catch {
            teardown()
            if let guardError = error as? InputGuard.GuardError {
                throw StartError.inputGuard(guardError)
            }
            throw error
        }

        installSafetyMonitoring()
    }

    func exit(reason: String) {
        guard isActive || inputGuard != nil || overlayWindow != nil else {
            return
        }
        teardown()
        onExit?(reason)
    }

    func shutdown() {
        teardown()
    }

    private func showOverlay() throws {
        guard let screen = currentCursorScreen() else {
            throw StartError.inputGuard(InputGuard.GuardError.tapCreationFailed)
        }

        let window = OverlayWindow(
            contentRect: screen.frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        window.isOpaque = true
        window.hasShadow = false
        window.backgroundColor = Palette.background
        window.isReleasedWhenClosed = false
        window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        window.level = NSWindow.Level(
            rawValue: Int(CGWindowLevelForKey(.mainMenuWindow)) + 1
        )

        let view = OverlayView(
            frame: NSRect(origin: .zero, size: screen.frame.size)
        )
        view.autoresizingMask = [.width, .height]
        view.onInput = { [weak self] command in
            self?.handle(command)
        }
        window.contentView = view
        overlayWindow = window
        overlayView = view
        refreshOverlay()

        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(view)
    }

    private func installSafetyMonitoring() {
        processActivity = ProcessInfo.processInfo.beginActivity(
            options: [.userInitiated, .idleSystemSleepDisabled],
            reason: "Fluorine trackpad handwriting capture"
        )

        let center = NotificationCenter.default
        notificationObservers.append(
            center.addObserver(
                forName: NSApplication.didResignActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                self?.exit(reason: "应用失去焦点，已自动退出书写模式，触摸板已恢复。")
            }
        )
        let workspaceCenter = NSWorkspace.shared.notificationCenter
        notificationObservers.append(
            workspaceCenter.addObserver(
                forName: NSWorkspace.willSleepNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                self?.exit(reason: "系统即将休眠，已退出书写模式。")
            }
        )
        notificationObservers.append(
            workspaceCenter.addObserver(
                forName: NSWorkspace.sessionDidResignActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                self?.exit(reason: "用户会话已切换，已退出书写模式。")
            }
        )

        let timer = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in
            guard let self, self.isActive else { return }
            if IsSecureEventInputEnabled() {
                self.exit(reason: "检测到系统安全输入，已自动退出书写模式。")
            }
        }
        secureInputTimer = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    private func teardown() {
        isActive = false

        // Input restoration must be the first teardown action.
        inputGuard?.stop()
        inputGuard = nil

        escapeHotKey?.unregister()
        escapeHotKey = nil

        secureInputTimer?.invalidate()
        secureInputTimer = nil
        for observer in notificationObservers {
            NotificationCenter.default.removeObserver(observer)
            NSWorkspace.shared.notificationCenter.removeObserver(observer)
        }
        notificationObservers.removeAll()

        if let processActivity {
            ProcessInfo.processInfo.endActivity(processActivity)
        }
        processActivity = nil

        overlayWindow?.orderOut(nil)
        overlayWindow?.close()
        overlayWindow = nil
        overlayView = nil
        currentStroke = nil
    }

    deinit {
        teardown()
    }

    private func handle(_ command: OverlayView.InputCommand) {
        guard isActive else { return }

        switch command {
        case .begin(let point, let size):
            guard currentStroke == nil else { return }
            if size.width > 1, size.height > 1 {
                trackpadSize = size
            }
            currentStroke = Stroke(points: [point])
            statusMessage = ""
            refreshOverlay()

        case .append(let point):
            guard var stroke = currentStroke else { return }
            if let last = stroke.points.last,
               hypot(point.x - last.x, point.y - last.y) < 0.0006 {
                return
            }
            stroke.points.append(point)
            currentStroke = stroke
            refreshOverlay()

        case .end(let point):
            guard var stroke = currentStroke else { return }
            if let last = stroke.points.last,
               hypot(point.x - last.x, point.y - last.y) >= 0.0002 {
                stroke.points.append(point)
            }
            if !stroke.points.isEmpty {
                strokes.append(stroke)
            }
            currentStroke = nil
            refreshOverlay()

        case .cancelStroke:
            currentStroke = nil
            statusMessage = "多指输入已取消，抬起所有手指后继续。"
            refreshOverlay()

        case .undo:
            guard currentStroke == nil else {
                statusMessage = "请先抬起正在书写的手指。"
                refreshOverlay()
                return
            }
            if strokes.popLast() != nil {
                statusMessage = "已撤销上一笔。"
            } else {
                NSSound.beep()
                statusMessage = "没有可撤销的笔画。"
            }
            refreshOverlay()

        case .adjustStrokeWidth(let delta):
            let newWidth = min(100, max(20, strokeWidth + delta))
            guard newWidth != strokeWidth else { return }
            strokeWidth = newWidth
            onStrokeWidthChange?(newWidth)
            statusMessage = "笔画粗细已调整为 \(newWidth) / 1000 em。"
            refreshOverlay()

        case .commit:
            guard currentStroke == nil else {
                statusMessage = "请先抬起手指，再按 Return 确认。"
                refreshOverlay()
                return
            }
            guard !strokes.isEmpty else {
                NSSound.beep()
                statusMessage = "请至少写一笔，再按 Return 确认。"
                refreshOverlay()
                return
            }
            guard let advance = onCommit?(strokes, trackpadSize) else {
                NSSound.beep()
                statusMessage = "保存失败，请查看主窗口提示。"
                refreshOverlay()
                return
            }

            character = advance.character
            index = advance.index
            total = advance.total
            strokes = []
            currentStroke = nil
            statusMessage = advance.statusMessage
            refreshOverlay()
            if advance.shouldExitAfterCommit {
                exit(reason: advance.statusMessage)
            }

        case .exit:
            exit(reason: "已按 Esc 退出书写模式，触摸板已恢复。")
        }
    }

    private func refreshOverlay() {
        var visibleStrokes = strokes
        if let currentStroke {
            visibleStrokes.append(currentStroke)
        }
        overlayView?.state = OverlayViewState(
            character: character,
            index: index,
            total: total,
            strokes: visibleStrokes,
            trackpadSize: trackpadSize,
            statusMessage: statusMessage,
            previewText: previewProvider?(16),
            strokeWidth: strokeWidth
        )
    }

    private func currentCursorScreen() -> NSScreen? {
        let location = NSEvent.mouseLocation
        return NSScreen.screens.first { screen in
            NSMouseInRect(location, screen.frame, false)
        } ?? NSScreen.main ?? NSScreen.screens.first
    }
}

final class OverlayWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}
