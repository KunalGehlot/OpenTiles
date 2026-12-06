import CoreMIDI
import XCTest
@testable import CoreMidiPlugin

/// MidiSession's receive block and sending, without a keyboard.
///
/// Virtual MIDI sources and destinations, which would stand in for a keyboard end to end, cannot
/// be made here: the simulator's test host refuses them (OSStatus -10844) because iOS asks for the
/// 'audio' background mode for that, and the app does not need it. Notes from a real keyboard are
/// on the iPad device checklist (PLAN.md) instead; the packet walk they go through is tested here.
final class MidiSessionTests: XCTestCase {

    // MARK: - Receiving

    /// The receive block walks every packet of a list, with each packet's own time, and every
    /// note inside a packet. A walk that lost its place after the first packet would drop or
    /// misread the rest.
    func testReceiveWalksEveryPacketWithItsTime() {
        let early: MIDITimeStamp = 1_000_000
        let late: MIDITimeStamp = 2_000_000
        var received: [(MidiNote, Double)] = []
        withEventList([
            (early, [0x2090_3C64]),
            (late, [0x20B0_4000, 0x2081_3C40, 0x2093_4000]),
            (0, [0x2092_4850])
        ]) { list in
            MidiSession.receive(list) { received.append(($0, $1)) }
        }
        // Checked first: indexing a shorter list below would crash the test run, not fail it.
        guard received.count == 4 else {
            return XCTFail("Expected 4 notes, got \(received.map { $0.0 })")
        }
        XCTAssertEqual(received.map { $0.0 }, [
            MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 100),
            MidiNote(isOn: false, channel: 1, pitch: 60, velocity: 64),
            MidiNote(isOn: false, channel: 3, pitch: 64, velocity: 0),
            MidiNote(isOn: true, channel: 2, pitch: 72, velocity: 80)
        ])
        XCTAssertEqual(received[0].1, HostClock.seconds(fromHostTime: early))
        XCTAssertEqual(received[1].1, HostClock.seconds(fromHostTime: late))
        XCTAssertEqual(received[2].1, HostClock.seconds(fromHostTime: late))
        // A zero time stamp means "now".
        XCTAssertEqual(received[3].1, HostClock.now(), accuracy: 1)
        XCTAssertGreaterThan(received[3].1, HostClock.seconds(fromHostTime: late))
    }

    // MARK: - Sending (P6-12)

    func testSendToADestinationThatIsGoneReturnsFalse() throws {
        let session = try MidiSession(onNote: { _, _ in }, onSources: { _ in }, onDestinations: { _ in })
        let taken = Set(session.destinations().map { $0.id })
        let missing = (Int32(1)...).first { !taken.contains($0) } ?? 1
        XCTAssertFalse(session.send(to: missing, messages: [(bytes: [0x90, 60, 100], time: nil)]))
    }

    // MARK: - Helpers

    /// Builds a MIDIEventList with one packet per entry (distinct times keep them apart).
    private func withEventList(
        _ packets: [(time: MIDITimeStamp, words: [UInt32])],
        _ body: (UnsafePointer<MIDIEventList>) -> Void
    ) {
        let size = 1024
        let raw = UnsafeMutableRawPointer.allocate(byteCount: size, alignment: 8)
        defer { raw.deallocate() }
        let list = raw.bindMemory(to: MIDIEventList.self, capacity: 1)
        var packet: UnsafeMutablePointer<MIDIEventPacket>? = MIDIEventListInit(list, ._1_0)
        for entry in packets {
            var words = entry.words
            packet = MIDIEventListAdd(list, size, packet!, entry.time, words.count, &words)
            XCTAssertNotNil(packet, "The event list is full")
        }
        XCTAssertEqual(Int(list.pointee.numPackets), packets.count)
        body(list)
    }
}
