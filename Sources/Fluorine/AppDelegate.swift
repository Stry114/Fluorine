import AppKit
import Foundation

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var controller: AppController?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let controller = AppController()
        self.controller = controller
        installMainMenu()
        controller.showMainWindow()
    }

    func applicationWillTerminate(_ notification: Notification) {
        controller?.applicationWillTerminate()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }

    @objc private func openTextFromMenu(_ sender: Any?) {
        controller?.requestOpenText()
    }

    @objc private func openFontFromMenu(_ sender: Any?) {
        controller?.requestOpenFont()
    }

    @objc private func exportFontFromMenu(_ sender: Any?) {
        controller?.requestExportFont()
    }

    private func installMainMenu() {
        let mainMenu = NSMenu()

        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu(title: "Fluorine")
        appItem.submenu = appMenu
        let quitItem = NSMenuItem(
            title: "退出 Fluorine",
            action: #selector(NSApplication.terminate(_:)),
            keyEquivalent: "q"
        )
        quitItem.target = NSApp
        appMenu.addItem(quitItem)

        let fileItem = NSMenuItem()
        mainMenu.addItem(fileItem)
        let fileMenu = NSMenu(title: "文件")
        fileItem.submenu = fileMenu

        let openTextItem = NSMenuItem(
            title: "打开文段…",
            action: #selector(openTextFromMenu(_:)),
            keyEquivalent: "o"
        )
        openTextItem.target = self
        fileMenu.addItem(openTextItem)

        let openFontItem = NSMenuItem(
            title: "打开半成品 TTF…",
            action: #selector(openFontFromMenu(_:)),
            keyEquivalent: "i"
        )
        openFontItem.target = self
        fileMenu.addItem(openFontItem)
        fileMenu.addItem(.separator())

        let exportItem = NSMenuItem(
            title: "导出并更新用户字体",
            action: #selector(exportFontFromMenu(_:)),
            keyEquivalent: "e"
        )
        exportItem.target = self
        fileMenu.addItem(exportItem)

        NSApp.mainMenu = mainMenu
    }
}
