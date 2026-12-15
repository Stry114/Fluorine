// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "Fluorine",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .executable(name: "Fluorine", targets: ["Fluorine"])
    ],
    targets: [
        .target(
            name: "FluorineCore"
        ),
        .executableTarget(
            name: "Fluorine",
            dependencies: ["FluorineCore"]
        ),
        .executableTarget(
            name: "FluorineVerify",
            dependencies: ["FluorineCore"]
        )
    ]
)
