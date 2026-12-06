import Capacitor
import XCTest
@testable import CoreMidiPlugin

/// The bridge class without a bridge: its methods answer the calls the web app makes
/// (apps/web/src/input/native-midi-input.ts), and its events reach a listener with the payload
/// src/definitions.ts promises. scripts/event-contract.test.mjs checks the names on both sides.
final class CoreMidiPluginTests: XCTestCase {
    private var plugin: CoreMidiPlugin!

    override func setUp() {
        plugin = CoreMidiPlugin()
        if plugin.eventListeners == nil { plugin.eventListeners = NSMutableDictionary() }
    }

    override func tearDown() {
        plugin = nil
    }

    func testEveryDeclaredMethodExists() {
        XCTAssertEqual(plugin.jsName, "CoreMidi")
        XCTAssertFalse(plugin.pluginMethods.isEmpty)
        for method in plugin.pluginMethods {
            let name = method.name ?? ""
            XCTAssertTrue(plugin.responds(to: NSSelectorFromString("\(name):")), "No @objc \(name)(_:)")
        }
    }

    func testANoteBecomesTheEventTheWebAppReads() {
        let on = CoreMidiPlugin.noteEvent(MidiNote(isOn: true, channel: 3, pitch: 64, velocity: 90), time: 12.5)
        XCTAssertEqual(on.name, "noteOn")
        XCTAssertEqual(on.data["pitch"] as? Int, 64)
        XCTAssertEqual(on.data["velocity"] as? Int, 90)
        XCTAssertEqual(on.data["channel"] as? Int, 3)
        XCTAssertEqual(on.data["time"] as? Double, 12.5)
        XCTAssertEqual(Set(on.data.keys), ["pitch", "velocity", "channel", "time"])

        let off = CoreMidiPlugin.noteEvent(MidiNote(isOn: false, channel: 0, pitch: 64, velocity: 0), time: 13)
        XCTAssertEqual(off.name, "noteOff")
        XCTAssertEqual(off.data["velocity"] as? Int, 0)
    }

    /// Without a bridge, events go out on the main queue; a listener added for the event gets the
    /// payload, a listener for another event does not.
    func testEmitReachesTheListenersOfThatEvent() {
        let heard = expectation(description: "noteOn listener called")
        let other = expectation(description: "noteOff listener not called")
        other.isInverted = true
        plugin.addEventListener("noteOn", listener: call("addListener", resolved: { data in
            XCTAssertEqual(data?["pitch"] as? Int, 60)
            heard.fulfill()
        }))
        plugin.addEventListener("noteOff", listener: call("addListener", resolved: { _ in other.fulfill() }))
        let event = CoreMidiPlugin.noteEvent(MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 100), time: 1)
        plugin.emit(event.name, event.data)
        wait(for: [heard, other], timeout: 2)
    }

    func testStartListAndStopAnswer() {
        expectResult(of: "start", run: plugin.start) { data in
            XCTAssertNotNil(data?["sources"] as? [Any], "start() resolves { sources }")
        }
        expectResult(of: "listSources", run: plugin.listSources) { data in
            XCTAssertNotNil(data?["sources"] as? [Any])
        }
        expectResult(of: "listDestinations", run: plugin.listDestinations) { data in
            XCTAssertNotNil(data?["destinations"] as? [Any])
        }
        expectResult(of: "stop", run: plugin.stop) { _ in }
    }

    func testGetTimeIsTheHostClock() {
        let before = HostClock.now()
        expectResult(of: "getTime", run: plugin.getTime) { data in
            let time = data?["time"] as? Double ?? -1
            XCTAssertGreaterThanOrEqual(time, before)
            XCTAssertLessThanOrEqual(time, HostClock.now())
        }
    }

    func testSendNeedsADestinationThatIsThere() {
        let rejected = expectation(description: "send without a destination is rejected")
        plugin.send(call("send", options: ["messages": []], resolved: { _ in
            XCTFail("send without a destination resolved")
        }, rejected: { _ in rejected.fulfill() }))
        wait(for: [rejected], timeout: 2)

        expectResult(of: "send", options: [
            "destination": Int(Int32.max), "messages": [["data": [0x90, 60, 100]]]
        ], run: plugin.send) { data in
            XCTAssertEqual(data?["sent"] as? Bool, false)
        }
        expectResult(of: "flush", options: ["destination": Int(Int32.max)], run: plugin.flush) { _ in }
        expectResult(of: "flush", run: plugin.flush) { _ in }
    }

    // MARK: - Helpers

    private func call(
        _ method: String, options: [String: Any] = [:],
        resolved: @escaping ([String: Any]?) -> Void,
        rejected: @escaping (String) -> Void = { XCTFail("Rejected: \($0)") }
    ) -> CAPPluginCall {
        CAPPluginCall(
            callbackId: UUID().uuidString, methodName: method, options: options,
            success: { result, _ in resolved(result?.data) },
            error: { error in rejected(error?.message ?? "") }
        )!
    }

    private func expectResult(
        of method: String, options: [String: Any] = [:], run: (CAPPluginCall) -> Void,
        check: @escaping ([String: Any]?) -> Void
    ) {
        let done = expectation(description: "\(method) resolves")
        run(call(method, options: options, resolved: { data in
            check(data)
            done.fulfill()
        }))
        wait(for: [done], timeout: 5)
    }
}
