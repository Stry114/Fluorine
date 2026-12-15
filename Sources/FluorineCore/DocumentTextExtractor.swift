import Foundation

public enum DocumentTextExtractorError: Error, LocalizedError {
    case docxArchiveFailed
    case docxXMLInvalid

    public var errorDescription: String? {
        switch self {
        case .docxArchiveFailed:
            return "无法从 DOCX 文件中读取正文。请确认文件没有损坏或加密。"
        case .docxXMLInvalid:
            return "DOCX 正文 XML 无法解析。"
        }
    }
}

public enum DocumentTextExtractor {
    public static func extractText(from url: URL) throws -> String {
        if url.pathExtension.lowercased() == "docx" {
            return try extractDOCXText(from: url)
        }
        return decodeTextData(try Data(contentsOf: url))
    }

    public static func decodeTextData(_ data: Data) -> String {
        if let value = String(data: data, encoding: .utf8) {
            return value
        }
        if let value = String(data: data, encoding: .utf16) {
            return value
        }
        let gb18030 = String.Encoding(
            rawValue: CFStringConvertEncodingToNSStringEncoding(
                CFStringEncoding(CFStringEncodings.GB_18030_2000.rawValue)
            )
        )
        if let value = String(data: data, encoding: gb18030) {
            return value
        }
        return String(decoding: data, as: UTF8.self)
    }

    private static func extractDOCXText(from url: URL) throws -> String {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/unzip")
        process.arguments = ["-p", url.path, "word/document.xml"]
        let output = Pipe()
        process.standardOutput = output
        process.standardError = FileHandle.nullDevice

        do {
            try process.run()
        } catch {
            throw DocumentTextExtractorError.docxArchiveFailed
        }

        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0, !data.isEmpty else {
            throw DocumentTextExtractorError.docxArchiveFailed
        }

        let parser = XMLParser(data: data)
        let delegate = DOCXXMLDelegate()
        parser.delegate = delegate
        guard parser.parse() else {
            throw DocumentTextExtractorError.docxXMLInvalid
        }
        return delegate.text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

private final class DOCXXMLDelegate: NSObject, XMLParserDelegate {
    private var paragraphs: [String] = []
    private var currentParagraph = ""
    private var isInsideTextElement = false

    var text: String {
        var result = paragraphs
        if !currentParagraph.isEmpty {
            result.append(currentParagraph)
        }
        return result.joined(separator: "\n")
    }

    func parser(
        _ parser: XMLParser,
        didStartElement elementName: String,
        namespaceURI: String?,
        qualifiedName qName: String?,
        attributes attributeDict: [String: String] = [:]
    ) {
        switch localName(elementName) {
        case "p":
            currentParagraph = ""
        case "t":
            isInsideTextElement = true
        case "tab":
            currentParagraph.append("\t")
        case "br", "cr":
            currentParagraph.append("\n")
        default:
            break
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        if isInsideTextElement {
            currentParagraph.append(string)
        }
    }

    func parser(
        _ parser: XMLParser,
        didEndElement elementName: String,
        namespaceURI: String?,
        qualifiedName qName: String?
    ) {
        switch localName(elementName) {
        case "t":
            isInsideTextElement = false
        case "p":
            paragraphs.append(currentParagraph)
            currentParagraph = ""
        default:
            break
        }
    }

    private func localName(_ elementName: String) -> String {
        elementName.split(separator: ":").last.map(String.init) ?? elementName
    }
}
