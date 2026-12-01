#!/usr/bin/env python3
"""Generate the background music for the promo video.

Written from scratch with additive synthesis so the track carries no licence
question at all: a slow four-chord pad (Am–F–C–G), a sparse music-box arpeggio
and a soft bass. The loop is seamless, so it can be tiled to any duration.
"""
import sys
import wave
import numpy as np

SAMPLE_RATE = 44100
CHORD_SECONDS = 8.0
NOTE = {
    'A2': 110.00, 'C3': 130.81, 'E3': 164.81, 'F2': 87.31, 'G2': 98.00,
    'A3': 220.00, 'B3': 246.94, 'C4': 261.63, 'D4': 293.66, 'E4': 329.63,
    'F3': 174.61, 'G3': 196.00, 'A3x': 233.08,
    'F4': 349.23, 'G4': 392.00, 'A4': 440.00, 'B4': 493.88, 'C5': 523.25,
    'D5': 587.33, 'E5': 659.25, 'F5': 698.46, 'G5': 783.99, 'A5': 880.00,
}

# Am7 – Fmaj7 – Cmaj7 – G6, voiced low for a calm bed.
CHORDS = [
    {'bass': 'A2', 'pad': ['A3', 'C4', 'E4', 'G4'], 'arp': ['A4', 'C5', 'E5', 'C5']},
    {'bass': 'F2', 'pad': ['F4', 'A4', 'C5', 'E5'], 'arp': ['F4', 'A4', 'C5', 'A4']},
    {'bass': 'C3', 'pad': ['E3', 'G3', 'C4', 'E4'], 'arp': ['C5', 'E5', 'G5', 'E5']},
    {'bass': 'G2', 'pad': ['D4', 'G4', 'B4', 'D5'], 'arp': ['G4', 'B4', 'D5', 'B4']},
]


def envelope(length, attack, release, total):
    env = np.ones(length)
    a = min(int(attack * SAMPLE_RATE), length)
    r = min(int(release * SAMPLE_RATE), length)
    if a > 0:
        env[:a] = np.linspace(0, 1, a) ** 1.6
    if r > 0:
        env[-r:] *= np.linspace(1, 0, r) ** 1.5
    return env


def pad_tone(freq, seconds, amp):
    n = int(seconds * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    # Slight detune + slow vibrato keeps it from sounding like a test tone.
    vibrato = 1 + 0.0016 * np.sin(2 * np.pi * 0.18 * t)
    wave_ = np.zeros(n)
    for detune in (-0.4, 0.0, 0.45):
        f = freq * (1 + detune / 100) * vibrato
        phase = 2 * np.pi * np.cumsum(f) / SAMPLE_RATE
        wave_ += np.sin(phase)
    wave_ /= 3
    # A touch of second harmonic adds warmth.
    wave_ += 0.12 * np.sin(2 * np.pi * freq * 2 * t)
    return amp * wave_ * envelope(n, 2.2, 2.6, seconds)


def pluck_tone(freq, seconds, amp):
    n = int(seconds * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    decay = np.exp(-t * 2.4)
    body = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 2 * t)
    body += 0.14 * np.sin(2 * np.pi * freq * 3.01 * t)
    attack = np.minimum(1, t / 0.012)
    return amp * body * decay * attack


def bass_tone(freq, seconds, amp):
    n = int(seconds * SAMPLE_RATE)
    t = np.arange(n) / SAMPLE_RATE
    wave_ = np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(2 * np.pi * freq * 2 * t)
    return amp * wave_ * envelope(n, 1.4, 2.2, seconds)


def build_loop():
    """One seamless 32-second pass over the four chords."""
    total = int(CHORD_SECONDS * SAMPLE_RATE) * len(CHORDS)
    left = np.zeros(total)
    right = np.zeros(total)

    for index, chord in enumerate(CHORDS):
        start = int(index * CHORD_SECONDS * SAMPLE_RATE)
        span = int(CHORD_SECONDS * SAMPLE_RATE)

        bass = bass_tone(NOTE[chord['bass']], CHORD_SECONDS, 0.16)
        # Pad notes enter slightly staggered, which reads as breathing.
        for offset, name in enumerate(chord['pad']):
            tone = pad_tone(NOTE[name], CHORD_SECONDS - offset * 0.35, 0.052)
            at = start + int(offset * 0.35 * SAMPLE_RATE)
            left[at:at + tone.size] += tone
            right[at:at + tone.size] += tone * 0.94
        left[start:start + span] += bass
        right[start:start + span] += bass

        # Arpeggio: one soft note every two beats, spread across the stereo field.
        step = CHORD_SECONDS / (len(chord['arp']) * 2)
        for position in range(len(chord['arp']) * 2):
            name = chord['arp'][position % len(chord['arp'])]
            at = start + int(position * step * SAMPLE_RATE)
            tone = pluck_tone(NOTE[name], 1.5, 0.085 if position % 2 == 0 else 0.06)
            pan = 0.5 + 0.22 * np.sin(position * 1.3)
            end = min(at + tone.size, total)
            left[at:end] += tone[:end - at] * (1 - pan) * 2
            right[at:end] += tone[:end - at] * pan * 2

    return np.vstack([left, right])


def smooth(stereo):
    """One-pole low pass: takes the edge off the synthesis."""
    out = np.empty_like(stereo)
    alpha = 0.22
    state = np.zeros(stereo.shape[0])
    for index in range(stereo.shape[1]):
        state = state + alpha * (stereo[:, index] - state)
        out[:, index] = state
    return out


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else 'bgm.wav'
    seconds = float(sys.argv[2]) if len(sys.argv) > 2 else 100.0

    loop = smooth(build_loop())
    loop_frames = loop.shape[1]
    needed = int(seconds * SAMPLE_RATE) + 1
    repeats = int(np.ceil(needed / loop_frames))
    track = np.tile(loop, (1, repeats))[:, :needed]

    # Master fades so the bed never starts or stops abruptly.
    fade_in = int(2.0 * SAMPLE_RATE)
    fade_out = int(3.5 * SAMPLE_RATE)
    track[:, :fade_in] *= np.linspace(0, 1, fade_in) ** 1.4
    track[:, -fade_out:] *= np.linspace(1, 0, fade_out) ** 1.6

    peak = np.max(np.abs(track))
    if peak > 0:
        track = track / peak * 0.62          # leave headroom under the voice
    pcm = np.clip(track.T, -1, 1)
    pcm = (pcm * 32767).astype('<i2')

    with wave.open(out_path, 'wb') as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(pcm.tobytes())

    print(f'bgm: {out_path}  {seconds:.1f}s  peak-normalised to 0.62')


if __name__ == '__main__':
    main()
