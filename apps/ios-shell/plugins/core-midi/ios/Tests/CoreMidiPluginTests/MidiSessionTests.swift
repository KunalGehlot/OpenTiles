import CoreMIDI
import XCTest
@testable import CoreMidiPlugin

/// MidiSession against CoreMIDI itself: virtual sources and destinations made by the test stand in
/// for a keyboard, so notes go through the real input port, the receive block's packet walk and
/// the output port, as they do on an iPad with a keyboard plugged in.
final class MidiSessionTests: XCTestCase {
    private var client = MIDIClientRef()
    private var endpoints: [MIDIEndpointRef] = []

    override func setUpWithError() throws {
        let status = MIDIClientCreateWithBlock("OpenTiles tests" as CFString, &client) { _ in }
        try XCTSkipIf(status != noErr, "CoreMIDI is not available here (OSStatus \(status))")
    }

    override func tearDown() {
        for endpoint in endpoints { MIDIEndpointDispose(endpoint) }
        endpoints.removeAll()
        MIDIClientDispose(client)
    }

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

    func testNotesFromASourceReachTheSession() throws {
        let source = try makeSource("OpenTiles test keyboard")
        let notes = NoteSink(expecting: 2)
        let session = try MidiSession(onNote: notes.add, onSources: { _ in }, onDestinations: { _ in })
        session.start()
        XCTAssertTrue(session.sources().contains { $0.name == "OpenTiles test keyboard" })

        send([0x2092_4064, 0x2082_4000], from: source)
        wait(for: [notes.done], timeout: 5)
        XCTAssertEqual(notes.notes, [
            MidiNote(isOn: true, channel: 2, pitch: 64, velocity: 100),
            MidiNote(isOn: false, channel: 2, pitch: 64, velocity: 0)
        ])
        XCTAssertEqual(notes.times.first ?? 0, HostClock.now(), accuracy: 5)
    }

    /// A keyboard plugged in while listening is reported and connected without another start().
    func testASourceThatAppearsLaterIsReportedAndConnected() throws {
        let notes = NoteSink(expecting: 1)
        let seen = expectation(description: "the new source is reported")
        seen.assertForOverFulfill = false
        let session = try MidiSession(
            onNote: notes.add,
            onSources: { sources in
                if sources.contains(where: { $0.name == "OpenTiles late keyboard" }) { seen.fulfill() }
            },
            onDestinations: { _ in }
        )
        session.start()
        let source = try makeSource("OpenTiles late keyboard")
        wait(for: [seen], timeout: 5)

        send([0x2090_3C50], from: source)
        wait(for: [notes.done], timeout: 5)
        XCTAssertEqual(notes.notes, [MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 80)])
    }

    func testAStoppedSessionHearsNothing() throws {
        let source = try makeSource("OpenTiles quiet keyboard")
        let notes = NoteSink(expecting: 1)
        notes.done.isInverted = true
        let session = try MidiSession(onNote: notes.add, onSources: { _ in }, onDestinations: { _ in })
        session.start()
        session.stop()
        send([0x2090_3C50], from: source)
        wait(for: [notes.done], timeout: 1)
        XCTAssertEqual(notes.notes, [])
    }

    // MARK: - Sending (P6-12)

    func testSendReachesADestination() throws {
        let words = WordSink(expecting: 2)
        let destination = try makeDestination("OpenTiles test piano", words)
        let session = try MidiSession(onNote: { _, _ in }, onSources: { _ in }, onDestinations: { _ in })
        let info = try XCTUnwrap(session.destinations().first { $0.name == "OpenTiles test piano" })
        XCTAssertEqual(info.id, uniqueID(of: destination))

        let sent = session.send(to: info.id, messages: [
            (bytes: [0x90, 60, 100], time: nil),
            (bytes: [0xF8], time: nil), // not a channel voice message: skipped
            (bytes: [0x80, 60, 0], time: HostClock.now() - 1) // in the past: now
        ])
        XCTAssertTrue(sent)
        wait(for: [words.done], timeout: 5)
        XCTAssertEqual(words.words, [0x2090_3C64, 0x2080_3C00])
        session.flush(info.id)
        session.flush(nil)
    }

    func testSendToADestinationThatIsGoneReturnsFalse() throws {
        let session = try MidiSession(onNote: { _, _ in }, onSources: { _ in }, onDestinations: { _ in })
        let taken = Set(session.destinations().map { $0.id })
        let missing = (Int32(1)...).first { !taken.contains($0) } ?? 1
        XCTAssertFalse(session.send(to: missing, messages: [(bytes: [0x90, 60, 100], time: nil)]))
    }

    func testANewDestinationIsReported() throws {
        let seen = expectation(description: "the new destination is reported")
        seen.assertForOverFulfill = false
        let session = try MidiSession(
            onNote: { _, _ in },
            onSources: { _ in },
            onDestinations: { list in
                if list.contains(where: { $0.name == "OpenTiles late piano" }) { seen.fulfill() }
            }
        )
        session.start()
        _ = try makeDestination("OpenTiles late piano", WordSink(expecting: 0))
        wait(for: [seen], timeout: 5)
    }

    // MARK: - Helpers

    private func makeSource(_ name: String) throws -> MIDIEndpointRef {
        var source = MIDIEndpointRef()
        let status = MIDISourceCreateWithProtocol(client, name as CFString, ._1_0, &source)
        try XCTSkipIf(status != noErr, "No virtual MIDI source here (OSStatus \(status))")
        endpoints.append(source)
        return source
    }

    private func makeDestination(_ name: String, _ sink: WordSink) throws -> MIDIEndpointRef {
        var destination = MIDIEndpointRef()
        let status = MIDIDestinationCreateWithProtocol(
            client, name as CFString, ._1_0, &destination
        ) { list, _ in
            var packet = UnsafeRawPointer(list) + MemoryLayout<MIDIEventList>.offset(of: \.packet)!
            for _ in 0..<list.pointee.numPackets {
                let header = packet.assumingMemoryBound(to: MIDIEventPacket.self)
                let count = Int(header.pointee.wordCount)
                let words = (packet + MemoryLayout<MIDIEventPacket>.offset(of: \.words)!)
                    .assumingMemoryBound(to: UInt32.self)
                for i in 0..<count { sink.add(words[i]) }
                packet += MemoryLayout<MIDIEventPacket>.offset(of: \.words)! + 4 * count
            }
        }
        try XCTSkipIf(status != noErr, "No virtual MIDI destination here (OSStatus \(status))")
        endpoints.append(destination)
        return destination
    }

    private func uniqueID(of endpoint: MIDIEndpointRef) -> Int32 {
        var id: Int32 = 0
        MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &id)
        return id
    }

    /// Sends the words as one packet from a virtual source, as a keyboard would.
    private func send(_ words: [UInt32], from source: MIDIEndpointRef) {
        withEventList([(0, words)]) { list in
            XCTAssertEqual(MIDIReceivedEventList(source, list), noErr)
        }
    }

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

/// Notes from CoreMIDI's receive thread, collected under a lock.
private final class NoteSink {
    let done: XCTestExpectation
    private let lock = NSLock()
    private var received: [(MidiNote, Double)] = []

    init(expecting count: Int) {
        done = XCTestExpectation(description: "\(count) notes")
        done.expectedFulfillmentCount = max(count, 1)
    }

    var add: MidiSession.NoteHandler {
        { [self] note, time in
            lock.lock()
            received.append((note, time))
            lock.unlock()
            done.fulfill()
        }
    }

    var notes: [MidiNote] { lock.lock(); defer { lock.unlock() }; return received.map { $0.0 } }
    var times: [Double] { lock.lock(); defer { lock.unlock() }; return received.map { $0.1 } }
}

/// Words a virtual destination received, collected under a lock.
private final class WordSink {
    let done: XCTestExpectation
    private let lock = NSLock()
    private var received: [UInt32] = []

    init(expecting count: Int) {
        done = XCTestExpectation(description: "\(count) words")
        done.expectedFulfillmentCount = max(count, 1)
    }

    func add(_ word: UInt32) {
        lock.lock()
        received.append(word)
        lock.unlock()
        done.fulfill()
    }

    var words: [UInt32] { lock.lock(); defer { lock.unlock() }; return received }
}
