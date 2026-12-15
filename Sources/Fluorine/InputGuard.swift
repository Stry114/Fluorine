import CoreGraphics
import Foundation

final class InputGuard {
    enum GuardError: LocalizedError {
        case tapCreationFailed

        var errorDescription: String? {
            switch self {
            case .tapCreationFailed:
                return "无法创建输入过滤事件 tap。请确认已授予辅助功能权限。"
            }
        }
    }

    var onFailSafe: ((String) -> Void)?
    private(set) var isActive = false

    private var tapPort: CFMachPort?
    private var runLoopSource: CFRunLoopSource?

    private static let filteredEventTypes: [CGEventType] = [
        .leftMouseDown,
        .leftMouseUp,
        .rightMouseDown,
        .rightMouseUp,
        .mouseMoved,
        .leftMouseDragged,
        .rightMouseDragged,
        .scrollWheel,
        .otherMouseDown,
        .otherMouseUp,
        .otherMouseDragged
    ]

    func start() throws {
        guard !isActive else { return }

        let mask = Self.filteredEventTypes.reduce(CGEventMask(0)) { partial, type in
            partial | (CGEventMask(1) << Int(type.rawValue))
        }

        let userInfo = Unmanaged.passUnretained(self).toOpaque()
        guard let port = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: Self.callback,
            userInfo: userInfo
        ) else {
            throw GuardError.tapCreationFailed
        }

        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, port, 0)
        tapPort = port
        runLoopSource = source
        isActive = true

        if let source {
            CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        }
        CGEvent.tapEnable(tap: port, enable: true)
    }

    func stop() {
        guard tapPort != nil || runLoopSource != nil else {
            isActive = false
            return
        }

        isActive = false
        if let port = tapPort {
            CGEvent.tapEnable(tap: port, enable: false)
            CFMachPortInvalidate(port)
        }
        if let source = runLoopSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .commonModes)
        }
        tapPort = nil
        runLoopSource = nil
    }

    deinit {
        stop()
    }

    private static let callback: CGEventTapCallBack = {
        _, type, event, userInfo in
        guard let userInfo else {
            return Unmanaged.passUnretained(event)
        }

        let guardObject = Unmanaged<InputGuard>
            .fromOpaque(userInfo)
            .takeUnretainedValue()

        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            guardObject.isActive = false
            let reason = type == .tapDisabledByTimeout
                ? "输入过滤响应超时，系统已自动恢复触摸板。"
                : "系统已禁用输入过滤，触摸板已恢复。"
            DispatchQueue.main.async {
                guardObject.onFailSafe?(reason)
            }
            return Unmanaged.passUnretained(event)
        }

        if guardObject.isActive {
            return nil
        }
        return Unmanaged.passUnretained(event)
    }
}
