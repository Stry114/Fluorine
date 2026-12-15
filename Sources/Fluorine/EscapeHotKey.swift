import Carbon.HIToolbox
import Foundation

final class EscapeHotKey {
    static let signature: OSType = 0x464C4F52 // 'FLOR'

    var onPress: (() -> Void)?
    private var hotKeyRef: EventHotKeyRef?
    private var handlerRef: EventHandlerRef?

    func register() -> Bool {
        if hotKeyRef != nil {
            return true
        }
        guard !IsSecureEventInputEnabled() else {
            return false
        }

        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )
        let userInfo = Unmanaged.passUnretained(self).toOpaque()
        let handlerStatus = InstallEventHandler(
            GetApplicationEventTarget(),
            escapeHotKeyCallback,
            1,
            &eventType,
            userInfo,
            &handlerRef
        )
        guard handlerStatus == noErr else {
            handlerRef = nil
            return false
        }

        let hotKeyID = EventHotKeyID(signature: Self.signature, id: 1)
        let registerStatus = RegisterEventHotKey(
            UInt32(kVK_Escape),
            0,
            hotKeyID,
            GetApplicationEventTarget(),
            OptionBits(kEventHotKeyExclusive),
            &hotKeyRef
        )
        guard registerStatus == noErr else {
            if let handlerRef {
                RemoveEventHandler(handlerRef)
            }
            handlerRef = nil
            hotKeyRef = nil
            return false
        }

        return true
    }

    func unregister() {
        if let hotKeyRef {
            UnregisterEventHotKey(hotKeyRef)
        }
        if let handlerRef {
            RemoveEventHandler(handlerRef)
        }
        hotKeyRef = nil
        handlerRef = nil
    }

    deinit {
        unregister()
    }
}

private func escapeHotKeyCallback(
    _ nextHandler: EventHandlerCallRef?,
    _ event: EventRef?,
    _ userData: UnsafeMutableRawPointer?
) -> OSStatus {
    guard let event, let userData else {
        return OSStatus(eventNotHandledErr)
    }

    var hotKeyID = EventHotKeyID()
    let status = GetEventParameter(
        event,
        EventParamName(kEventParamDirectObject),
        EventParamType(typeEventHotKeyID),
        nil,
        MemoryLayout<EventHotKeyID>.size,
        nil,
        &hotKeyID
    )
    guard status == noErr, hotKeyID.signature == EscapeHotKey.signature else {
        return OSStatus(eventNotHandledErr)
    }

    let hotKey = Unmanaged<EscapeHotKey>
        .fromOpaque(userData)
        .takeUnretainedValue()
    hotKey.onPress?()
    return noErr
}
