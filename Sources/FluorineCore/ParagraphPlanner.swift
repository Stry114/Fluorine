import Foundation

public enum ParagraphPlanner {
    public static func uniqueVisibleCharacters(in text: String) -> [String] {
        var seen = Set<String>()
        var result: [String] = []

        for character in text {
            let value = String(character)
            guard value.unicodeScalars.count == 1,
                  let scalar = value.unicodeScalars.first,
                  scalar.value >= 0x20,
                  scalar.value <= 0xFFFF,
                  !CharacterSet.whitespacesAndNewlines.contains(scalar) else {
                continue
            }
            if seen.insert(value).inserted {
                result.append(value)
            }
        }
        return result
    }

    public static func missingCharacters(
        in text: String,
        hasGlyph: (String) -> Bool
    ) -> [String] {
        uniqueVisibleCharacters(in: text).filter { !hasGlyph($0) }
    }

    public static func rerecordQueue(for selection: String) -> [String] {
        uniqueVisibleCharacters(in: selection)
    }
}
