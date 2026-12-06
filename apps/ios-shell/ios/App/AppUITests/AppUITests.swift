import XCTest

/// Starts the app on a simulator and walks through the web app inside it (PLAN.md P3-10). The app
/// is the web build in a WKWebView, so these find the page's own headings, links and texts through
/// accessibility, the way VoiceOver does. A change that breaks the app's WebView (a script that
/// fails to load from capacitor://, a missing file, a blank page) fails here, in CI, instead of on
/// the maintainer's iPad.
final class AppUITests: XCTestCase {
    /// Generous: the first launch on a fresh CI simulator also compiles the WebAssembly engine and
    /// Verovio.
    private let timeout: TimeInterval = 60

    override func setUp() {
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
    }

    /// A rotated simulator stays rotated for the next test (and for a retry of this one).
    override func tearDown() {
        XCUIDevice.shared.orientation = .portrait
    }

    func testHomeOpensACataloguePieceInWaitMode() {
        let web = launch()
        let piece = link(in: web, containing: "Ode to Joy (theme)")
        tap(piece, in: web, until: text(in: web, containing: "Step 1/"))
        attachScreenshot(named: "Practice")
    }

    func testAChordDrillStartsFromTheDrillsPage() {
        let web = launch()
        let chords = link(in: web, containing: "Chords")
        let start = web.links["Start chords"].firstMatch
        tap(web.links["Drills"].firstMatch, in: web, until: chords)
        tap(chords, in: web, until: start)
        tap(start, in: web, until: text(in: web, containing: "Chord 1/"))
        attachScreenshot(named: "Chord drill")
    }

    /// The keyboard canvas draws, lights the keys the first step wants (Ode to Joy opens on C3 in
    /// the left hand and E4 in the right), and judges taps on it: a key that is not lit counts as
    /// a wrong note and does not move on, tapping the lit keys moves wait mode to step 2. The keys
    /// are found on a screenshot of the canvas, so the test taps what a learner would see.
    func testTappingTheLitKeysMovesWaitModeOn() {
        let web = launch()
        let keyboard = openOdeToJoy(in: web)
        let row = litKeys(on: keyboard)
        XCTAssertEqual(row.lit.count, 2, "Step 1 lights C3 and E4: \(row)")

        tapKey(on: keyboard, at: row.unlitKey)
        expectText(in: web, containing: "1 wrong")
        XCTAssertTrue(text(in: web, containing: "Step 1/").exists, "A wrong key moved wait mode on")

        for x in row.lit { tapKey(on: keyboard, at: x) }
        expectText(in: web, containing: "Step 2/")
        XCTAssertTrue(text(in: web, containing: "1 wrong").exists, "A lit key counted as wrong")
        attachScreenshot(named: "Step 2")
    }

    /// Turning the iPad keeps the practice screen usable (spec: the layout survives rotation): the
    /// controls stay on screen and tappable, the keyboard fits the window, and a tap on it still
    /// lands on the key it shows.
    func testThePracticeScreenSurvivesRotation() {
        let web = launch()
        let keyboard = openOdeToJoy(in: web)
        expectUsable(web, keyboard, "portrait")

        turn(to: .landscapeLeft)
        expectUsable(web, keyboard, "landscape")
        attachScreenshot(named: "Landscape")

        let row = litKeys(on: keyboard)
        XCTAssertEqual(row.lit.count, 2, "Step 1 lights C3 and E4 in landscape: \(row)")
        for x in row.lit { tapKey(on: keyboard, at: x) }
        expectText(in: web, containing: "Step 2/")

        turn(to: .portrait)
        expectUsable(web, keyboard, "portrait again")
    }

    /// The Score view engraves the piece with Verovio inside the app (WebAssembly from
    /// capacitor://): the score panel appears, "Drawing the score…" goes away, and the panel holds
    /// ink and Verovio's own SVG (glyphs and the part name), not a blank box or an error line.
    func testTheScoreViewEngravesTheScore() {
        let web = launch()
        _ = openOdeToJoy(in: web)
        let scoreView = web.switches["Score"].firstMatch
        XCTAssertTrue(scoreView.waitForExistence(timeout: timeout), "No Score view switch")
        scoreView.tap()

        let panel = web.otherElements.matching(NSPredicate(format: "label BEGINSWITH 'Score, '"))
            .firstMatch
        XCTAssertTrue(panel.waitForExistence(timeout: timeout), "No score panel")
        let drawing = text(in: web, containing: "Drawing the score")
        let drawn = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: drawing)
        wait(for: [drawn], timeout: timeout)
        XCTAssertGreaterThan(panel.frame.height, 80, "The score panel is \(panel.frame)")

        // Verovio's SVG is not in the accessibility tree; its ink is in the pixels. Polled, as the
        // engraved strip can land a frame after the status text goes.
        var ink = 0.0
        let deadline = Date().addingTimeInterval(20)
        repeat {
            ink = inkShare(of: panel)
            if ink > 0.01 { break }
            Thread.sleep(forTimeInterval: 0.5)
        } while Date() < deadline
        attachScreenshot(named: "Score")
        XCTAssertGreaterThan(ink, 0.01, "The score panel is blank (ink \(ink))")
        // WebKit exposes Verovio's SVG: its glyphs as images and its text (the part name, the
        // fingering) as static text. Only an engraved score has them.
        XCTAssertTrue(panel.staticTexts["Piano"].exists, "No engraved part name in the score")
        XCTAssertGreaterThan(panel.images.count, 20, "Too few engraved glyphs in the score")
    }

    // MARK: - Helpers

    /// Launches the app and waits for the Home page's heading.
    private func launch() -> XCUIElement {
        let app = XCUIApplication()
        app.launch()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: timeout), "No web view")
        expectText(in: web, containing: "Free piano practice")
        return web
    }

    /// A link whose text contains `label`: a card's link reads its title and the lines under it.
    private func link(in web: XCUIElement, containing label: String) -> XCUIElement {
        web.links.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
    }

    private func text(in web: XCUIElement, containing text: String) -> XCUIElement {
        web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    /// Waits for `element`, scrolls the page until it can be tapped (a card may start below the
    /// fold in portrait), taps it and waits for `next`, the sign that the tap was taken. WebKit
    /// takes a tap for a hover when the page changes under the finger, which a page still loading
    /// does (seen on CI's slower simulator: "Drills" lit up and nothing happened), so it taps again
    /// as a person would.
    private func tap(
        _ element: XCUIElement, in web: XCUIElement, until next: XCUIElement,
        file: StaticString = #filePath, line: UInt = #line
    ) {
        guard element.waitForExistence(timeout: timeout) else {
            attachScreenshot(named: "Missing element")
            XCTFail("Not found: \(element)", file: file, line: line)
            return
        }
        for _ in 0..<6 where !element.isHittable {
            web.swipeUp()
        }
        for attempt in 1...3 {
            if attempt > 1 && !element.exists { break }
            element.tap()
            if next.waitForExistence(timeout: attempt < 3 ? 10 : timeout) { return }
        }
        attachScreenshot(named: "Tap not taken")
        XCTFail("Tapped \(element), but \(next) did not appear", file: file, line: line)
    }

    /// Opens Ode to Joy (theme) in wait mode and returns its keyboard canvas.
    private func openOdeToJoy(in web: XCUIElement) -> XCUIElement {
        let piece = link(in: web, containing: "Ode to Joy (theme)")
        tap(piece, in: web, until: text(in: web, containing: "Step 1/"))
        let keyboard = web.images["Falling notes and piano keyboard"].firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: timeout), "No keyboard canvas")
        return keyboard
    }

    /// The keyboard's bottom row as drawn: the centres of the lit keys and of one key well away
    /// from them, in points from the canvas's left edge, and how many key edges it shows.
    private struct KeyRow: CustomStringConvertible {
        var lit: [CGFloat] = []
        var unlitKey: CGFloat = 0
        var edges = 0
        var description: String { "lit \(lit), edges \(edges), unlit \(unlitKey)" }
    }

    /// Waits for the canvas to draw a keyboard (at least two octaves of key edges) with lit keys,
    /// and reads them off a screenshot 3 points above its bottom edge, where only white keys reach.
    private func litKeys(
        on keyboard: XCUIElement, file: StaticString = #filePath, line: UInt = #line
    ) -> KeyRow {
        var row = KeyRow()
        let deadline = Date().addingTimeInterval(timeout)
        repeat {
            row = readKeyRow(keyboard.screenshot().image)
            if row.edges >= 14 && !row.lit.isEmpty { return row }
            Thread.sleep(forTimeInterval: 0.5)
        } while Date() < deadline
        attachScreenshot(named: "Keyboard not drawn")
        XCTFail("No keyboard with lit keys on the canvas: \(row)", file: file, line: line)
        return row
    }

    private func readKeyRow(_ image: UIImage) -> KeyRow {
        let pixels = rgba(image)
        let scale = image.scale
        let y = pixels.height - Int((3 * scale).rounded())
        guard pixels.width > 0, y > 0 else { return KeyRow() }
        var row = KeyRow()
        var litStart: Int?
        var lastEdge = -100
        var edges: [Int] = []
        for x in 0...pixels.width {
            let (r, g, b) = x < pixels.width ? pixels.at(x, y) : (255, 255, 255)
            let saturated = max(r, g, b) - min(r, g, b) > 60
            if saturated, litStart == nil { litStart = x }
            if !saturated, let start = litStart {
                // A lit key is a key wide; a stray coloured pixel (antialiasing) is not.
                if CGFloat(x - start) / scale > 12 {
                    row.lit.append(CGFloat(start + x) / 2 / scale)
                }
                litStart = nil
            }
            // A key edge: a grey line between white keys.
            if !saturated, (r + g + b) / 3 < 225, x - lastEdge > Int(8 * scale) {
                edges.append(x)
                lastEdge = x
            }
        }
        row.edges = edges.count
        // The middle of the first white key well clear of the lit ones.
        for (a, b) in zip(edges, edges.dropFirst()) {
            let centre = CGFloat(a + b) / 2 / scale
            if CGFloat(b - a) / scale > 16, row.lit.allSatisfy({ abs($0 - centre) > 60 }) {
                row.unlitKey = centre
                break
            }
        }
        return row
    }

    /// Taps the canvas `x` points from its left edge, 12 points above its bottom: on a white key,
    /// below the black keys.
    private func tapKey(on keyboard: XCUIElement, at x: CGFloat) {
        let frame = keyboard.frame
        keyboard.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: x, dy: frame.height - 12))
            .tap()
    }

    /// The share of an element's pixels that are dark (ink).
    private func inkShare(of element: XCUIElement) -> Double {
        let pixels = rgba(element.screenshot().image)
        guard pixels.width > 0, pixels.height > 0 else { return 0 }
        var dark = 0
        for y in stride(from: 0, to: pixels.height, by: 2) {
            for x in stride(from: 0, to: pixels.width, by: 2) {
                let (r, g, b) = pixels.at(x, y)
                if (r + g + b) / 3 < 110 { dark += 1 }
            }
        }
        return Double(dark) / Double((pixels.width / 2) * (pixels.height / 2))
    }

    /// Rotates the simulator and waits until the window has turned and the page has laid itself
    /// out again (the keyboard canvas as wide as the window).
    private func turn(to orientation: UIDeviceOrientation, file: StaticString = #filePath, line: UInt = #line) {
        XCUIDevice.shared.orientation = orientation
        let app = XCUIApplication()
        let keyboard = app.webViews.images["Falling notes and piano keyboard"].firstMatch
        let wide = orientation.isLandscape
        let deadline = Date().addingTimeInterval(15)
        repeat {
            let window = app.windows.firstMatch.frame
            if (window.width > window.height) == wide && abs(keyboard.frame.width - window.width) < 1 {
                Thread.sleep(forTimeInterval: 1)  // the page's own resize handlers
                return
            }
            Thread.sleep(forTimeInterval: 0.25)
        } while Date() < deadline
        attachScreenshot(named: "Not turned")
        XCTFail("The app did not turn to \(orientation.rawValue)", file: file, line: line)
    }

    /// The practice controls and the keyboard are on screen, inside the window and tappable.
    private func expectUsable(
        _ web: XCUIElement, _ keyboard: XCUIElement, _ when: String,
        file: StaticString = #filePath, line: UInt = #line
    ) {
        let window = XCUIApplication().windows.firstMatch.frame
        let controls = [
            web.switches["Wait"].firstMatch,
            web.switches["Right"].firstMatch,
            web.switches["Score"].firstMatch,
            web.buttons["Restart"].firstMatch,
            web.buttons["Options"].firstMatch,
            text(in: web, containing: "Step "),
        ]
        for control in controls {
            XCTAssertTrue(control.waitForExistence(timeout: 10), "\(when): missing \(control)",
                          file: file, line: line)
            XCTAssertTrue(control.isHittable, "\(when): cannot tap \(control)", file: file, line: line)
            XCTAssertTrue(window.contains(control.frame),
                          "\(when): \(control) at \(control.frame) is outside \(window)",
                          file: file, line: line)
        }
        let keys = keyboard.frame
        XCTAssertTrue(keyboard.isHittable, "\(when): cannot tap the keyboard", file: file, line: line)
        XCTAssertTrue(window.insetBy(dx: -0.5, dy: -0.5).contains(keys),
                      "\(when): keyboard \(keys) is outside \(window)", file: file, line: line)
        XCTAssertGreaterThan(keys.height, 150, "\(when): keyboard \(keys) too short",
                             file: file, line: line)
    }

    /// An image's pixels as 8-bit RGBA at its own scale, drawn upright (a landscape screenshot
    /// carries its rotation in imageOrientation).
    private func rgba(_ image: UIImage) -> Pixels {
        let width = Int(image.size.width * image.scale)
        let height = Int(image.size.height * image.scale)
        guard width > 0, height > 0 else { return Pixels(width: 0, height: 0, data: []) }
        var data = [UInt8](repeating: 0, count: width * height * 4)
        data.withUnsafeMutableBytes { buffer in
            guard let context = CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            ) else { return }
            UIGraphicsPushContext(context)
            context.translateBy(x: 0, y: CGFloat(height))
            context.scaleBy(x: image.scale, y: -image.scale)
            image.draw(in: CGRect(origin: .zero, size: image.size))
            UIGraphicsPopContext()
        }
        return Pixels(width: width, height: height, data: data)
    }

    private struct Pixels {
        let width: Int
        let height: Int
        let data: [UInt8]

        func at(_ x: Int, _ y: Int) -> (Int, Int, Int) {
            let i = (y * width + x) * 4
            return (Int(data[i]), Int(data[i + 1]), Int(data[i + 2]))
        }
    }

    private func expectText(
        in web: XCUIElement, containing text: String, file: StaticString = #filePath, line: UInt = #line
    ) {
        if !self.text(in: web, containing: text).waitForExistence(timeout: timeout) {
            attachScreenshot(named: "Missing text")
            XCTFail("No text containing “\(text)”", file: file, line: line)
        }
    }

    private func attachScreenshot(named name: String) {
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
    }
}
