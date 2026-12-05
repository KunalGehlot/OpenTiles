import XCTest
@testable import CoreMidiPlugin

final class UniversalPacketTests: XCTestCase {
    private func notes(_ words: [UInt32]) -> [MidiNote] {
        var notes: [MidiNote] = []
        words.withUnsafeBufferPointer { buffer in
            UniversalPacket.forEachNote(in: buffer) { notes.append($0) }
        }
        return notes
    }

    func testNoteOn() {
        // Type 2, group 0, note-on (0x9) on channel 0: C4 (60) at velocity 100.
        XCTAssertEqual(
            notes([0x2090_3C64]),
            [MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 100)]
        )
    }

    func testNoteOff() {
        XCTAssertEqual(
            notes([0x2085_3C40]),
            [MidiNote(isOn: false, channel: 5, pitch: 60, velocity: 64)]
        )
    }

    func testNoteOnWithVelocityZeroIsNoteOff() {
        XCTAssertEqual(
            notes([0x2093_4000]),
            [MidiNote(isOn: false, channel: 3, pitch: 64, velocity: 0)]
        )
    }

    func testSkipsOtherMessagesByTheirLength() {
        // The payload words of the longer packets look like note-ons; a parser that lost its
        // place would report them.
        let words: [UInt32] = [
            0x20B0_4000, // control change, one word
            0x3016_7E7F, 0x2090_3C64, // SysEx 7, two words
            0xF000_0000, 0x2090_3C64, 0x2090_3C64, 0x2090_3C64, // stream message, four words
            0x10F8_0000, // timing clock, one word
            0x2091_4850 // note-on, channel 1, pitch 72, velocity 80
        ]
        XCTAssertEqual(notes(words), [MidiNote(isOn: true, channel: 1, pitch: 72, velocity: 80)])
    }

    func testKeepsOrderWithinAPacket() {
        XCTAssertEqual(
            notes([0x2090_3C64, 0x2080_3C00, 0x2090_4050]).map { $0.isOn },
            [true, false, true]
        )
    }

    func testWordCounts() {
        XCTAssertEqual(UniversalPacket.wordCount(ofType: 0x2), 1)
        XCTAssertEqual(UniversalPacket.wordCount(ofType: 0x4), 2)
        XCTAssertEqual(UniversalPacket.wordCount(ofType: 0xB), 3)
        XCTAssertEqual(UniversalPacket.wordCount(ofType: 0x5), 4)
        XCTAssertEqual(UniversalPacket.wordCount(ofType: 0xF), 4)
    }

    func testGroupIsIgnoredAndChannelKept() {
        // Group 5 (bits 24-27), note-on on channel 9: the group only routes, it does not change the note.
        XCTAssertEqual(
            notes([0x2599_3C64]),
            [MidiNote(isOn: true, channel: 9, pitch: 60, velocity: 100)]
        )
        XCTAssertEqual(
            notes([0x2F8F_0140]),
            [MidiNote(isOn: false, channel: 15, pitch: 1, velocity: 64)]
        )
    }

    func testBoundaryPitchesAndVelocities() {
        XCTAssertEqual(
            notes([0x2090_0001, 0x2090_7F7F, 0x2080_7F7F, 0x2080_0000]),
            [
                MidiNote(isOn: true, channel: 0, pitch: 0, velocity: 1),
                MidiNote(isOn: true, channel: 0, pitch: 127, velocity: 127),
                MidiNote(isOn: false, channel: 0, pitch: 127, velocity: 127),
                MidiNote(isOn: false, channel: 0, pitch: 0, velocity: 0)
            ]
        )
    }

    func testHighBitsOfDataBytesAreMasked() {
        // Data bytes are 7-bit; a stray top bit must not leak into pitch or velocity.
        XCTAssertEqual(
            notes([0x2090_BCE4]),
            [MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 100)]
        )
    }

    func testMidi2ChannelVoiceIsSkippedWithItsSecondWord() {
        // Type 4 (MIDI 2.0 note-on) is two words; the input port asks for MIDI 1.0 so it should not
        // arrive, but if it does it is skipped whole and its payload is never read as a note.
        let words: [UInt32] = [0x4090_3C00, 0x2090_3C64, 0x2091_4050]
        XCTAssertEqual(notes(words), [MidiNote(isOn: true, channel: 1, pitch: 64, velocity: 80)])
    }

    func testPolyPressureAndOtherChannelMessagesAreNotNotes() {
        let words: [UInt32] = [0x20A0_3C40, 0x20C0_0500, 0x20D0_4000, 0x20E0_0040, 0x20B0_7B00]
        XCTAssertEqual(notes(words), [])
    }

    func testSystemMessagesAreIgnored() {
        // Type 1: system real-time and common (clock, start, active sensing, song select).
        XCTAssertEqual(notes([0x10F8_0000, 0x10FA_0000, 0x10FE_0000, 0x10F3_0500]), [])
    }

    func testTruncatedPacketsDoNotOverrun() {
        // A four-word packet with only two words left, a two-word packet with one left, and a
        // three-word one cut short: nothing is read past the buffer and no note appears.
        XCTAssertEqual(notes([0x5000_0000, 0x2090_3C64]), [])
        XCTAssertEqual(notes([0x4090_3C64]), [])
        XCTAssertEqual(notes([0xB000_0000, 0x2090_3C64]), [])
        // A complete note before the truncated tail is still reported.
        XCTAssertEqual(
            notes([0x2090_3C64, 0xF000_0000]),
            [MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 100)]
        )
    }

    func testEmptyBufferHasNoNotes() {
        XCTAssertEqual(notes([]), [])
    }

    func testNoteFromWordRejectsOtherStatuses() {
        XCTAssertNil(UniversalPacket.note(fromMidi1Word: 0x20B0_4000))
        XCTAssertNil(UniversalPacket.note(fromMidi1Word: 0x20F0_0000))
        XCTAssertNotNil(UniversalPacket.note(fromMidi1Word: 0x2080_0000))
    }

    func testWordCountsForEveryType() {
        let expected: [UInt32: Int] = [
            0x0: 1, 0x1: 1, 0x2: 1, 0x3: 2, 0x4: 2, 0x5: 4, 0x6: 1, 0x7: 1,
            0x8: 2, 0x9: 2, 0xA: 2, 0xB: 3, 0xC: 3, 0xD: 4, 0xE: 4, 0xF: 4
        ]
        for (type, count) in expected {
            XCTAssertEqual(UniversalPacket.wordCount(ofType: type), count, "type \(type)")
        }
    }

    func testHostClockIsInSecondsAndMonotonic() {
        XCTAssertEqual(HostClock.seconds(fromHostTime: 0), 0)
        let first = HostClock.now()
        let second = HostClock.now()
        XCTAssertGreaterThan(first, 0)
        XCTAssertGreaterThanOrEqual(second, first)
    }
}

final class OutgoingPacketTests: XCTestCase {
    func testChannelVoiceMessagesBecomeType2Words() {
        // Note-on C4 velocity 100 on channel 0, the same word the parser reads back.
        XCTAssertEqual(UniversalPacket.midi1Word([0x90, 60, 100]), 0x2090_3C64)
        XCTAssertEqual(UniversalPacket.midi1Word([0xB0, 64, 127]), 0x20B0_407F)
        // Program change has one data byte.
        XCTAssertEqual(UniversalPacket.midi1Word([0xC2, 5]), 0x20C2_0500)
        var parsed: [MidiNote] = []
        [UInt32(0x2090_3C64)].withUnsafeBufferPointer { buffer in
            UniversalPacket.forEachNote(in: buffer) { parsed.append($0) }
        }
        XCTAssertEqual(parsed, [MidiNote(isOn: true, channel: 0, pitch: 60, velocity: 100)])
    }

    func testOnlyChannelVoiceMessagesAreSent() {
        XCTAssertNil(UniversalPacket.midi1Word([0xF0, 1, 2]))
        XCTAssertNil(UniversalPacket.midi1Word([0x40]))
        XCTAssertNil(UniversalPacket.midi1Word([]))
    }

    func testOutgoingBoundariesAndMasking() {
        XCTAssertEqual(UniversalPacket.midi1Word([0x80, 0, 0]), 0x2080_0000)
        XCTAssertEqual(UniversalPacket.midi1Word([0xEF, 127, 127]), 0x20EF_7F7F)
        // Data bytes above 127 or negative are masked to 7 bits.
        XCTAssertEqual(UniversalPacket.midi1Word([0x90, 0xBC, 0xE4]), 0x2090_3C64)
        XCTAssertEqual(UniversalPacket.midi1Word([0x90, -1, 300]), 0x2090_7F2C)
        // Status bytes just outside the channel voice range.
        XCTAssertNil(UniversalPacket.midi1Word([0x7F, 1, 2]))
        XCTAssertNil(UniversalPacket.midi1Word([0xF0]))
        // A status byte alone is padded with zeros.
        XCTAssertEqual(UniversalPacket.midi1Word([0x90]), 0x2090_0000)
    }

    func testOutgoingWordParsesBackToTheSameNote() {
        for pitch in [0, 1, 60, 126, 127] {
            for velocity in [1, 64, 127] {
                let word = UniversalPacket.midi1Word([0x90 | 7, pitch, velocity])
                XCTAssertNotNil(word)
                XCTAssertEqual(
                    UniversalPacket.note(fromMidi1Word: word ?? 0),
                    MidiNote(isOn: true, channel: 7, pitch: UInt8(pitch), velocity: UInt8(velocity))
                )
            }
        }
    }

    func testHostTimeRoundTripsAndThePastIsNow() {
        let later = HostClock.now() + 0.25
        let ticks = HostClock.hostTime(fromSeconds: later)
        XCTAssertEqual(HostClock.seconds(fromHostTime: ticks), later, accuracy: 1e-6)
        XCTAssertEqual(HostClock.hostTime(fromSeconds: HostClock.now() - 1), 0)
        XCTAssertEqual(HostClock.hostTime(fromSeconds: .nan), 0)
        XCTAssertEqual(HostClock.hostTime(fromSeconds: .infinity), 0)
    }
}
