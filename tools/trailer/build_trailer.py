#!/usr/bin/env python3
"""Renders the grey-box trailer: Blender frames, synthesized placeholder sound, captions, MP4.

    python3 tools/trailer/build_trailer.py --work /path/to/scratch [--skip-render]

Needs blender, xvfb-run and ffmpeg. All sound is generated here, so nothing has a third-party licence.
"""
import argparse
import math
import random
import struct
import subprocess
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
FPS = 24
FRAMES = 648
RATE = 44100
LENGTH = FRAMES / FPS
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

# start, end, size, vertical position, text
CAPTIONS = [
    (0.7, 3.7, 34, 'h-96', 'A small ship. A lot of empty space.'),
    (4.3, 7.7, 34, 'h-96', '[Destination: Mars Surface]'),
    (8.2, 10.3, 34, 'h-96', '[Initialize Jump Drive]'),
    (10.8, 13.1, 34, 'h-96', 'Mars Surface  ·  Gravity 0.38 g'),
    (13.5, 15.8, 34, 'h-96', '[Deploy Mineral Extractor]'),
    (16.3, 19.7, 34, 'h-96', 'Machines keep working while you are away'),
    (20.2, 22.3, 34, 'h-96', '[Splice Genome]'),
    (23.0, LENGTH, 64, '96', 'SPACE IDLE BOTANIST'),
    (23.8, LENGTH, 26, '186', 'Grey box prototype'),
]


def render(folder, chunk=96):
    # Blender's software renderer can crash on long runs: render short chunks and only what is missing.
    for _ in range(3 * FRAMES // chunk):
        missing = [n for n in range(1, FRAMES + 1) if not complete(folder / ('f%04d.png' % n))]
        if not missing:
            return
        subprocess.run(['xvfb-run', '-a', 'blender', '-b', '--python-exit-code', '1', '--python',
                        str(HERE / 'greybox_scene.py'), '--', '--out', str(folder),
                        '--frames', ','.join(map(str, missing[:chunk]))], stdout=subprocess.DEVNULL)
    raise SystemExit('rendering keeps failing')


def complete(image):
    # A finished PNG ends with its IEND chunk.
    return image.exists() and image.read_bytes()[-8:-4] == b'IEND'


def soundtrack(path):
    left = [0.0] * int(LENGTH * RATE)
    right = list(left)
    rnd = random.Random(4)

    def add(start, seconds, sample, pan=0.0):
        first = int(start * RATE)
        for i in range(int(seconds * RATE)):
            if first + i >= len(left):
                break
            value = sample(i / RATE, seconds)
            left[first + i] += value * (1 - max(0, pan))
            right[first + i] += value * (1 + min(0, pan))

    def tone(freq, volume, attack=0.02, release=0.2, shimmer=0.0):
        def sample(t, seconds):
            envelope = min(1, t / attack) * min(1, max(0, seconds - t) / release)
            wobble = 1 + shimmer * math.sin(t * 5.1)
            phase = 2 * math.pi * freq * t
            return volume * envelope * wobble * (math.sin(phase) + 0.25 * math.sin(2 * phase))
        return sample

    def pluck(freq, volume, decay=7.0):
        return lambda t, seconds: volume * math.exp(-t * decay) * min(1, t * 400) * math.sin(2 * math.pi * freq * t)

    def noise(volume, envelope, smooth):
        state = [0.0]

        def sample(t, seconds):
            state[0] += smooth * (rnd.uniform(-1, 1) - state[0])
            return volume * envelope(t, seconds) * state[0]
        return sample

    def thump(volume):
        return lambda t, seconds: volume * math.exp(-t * 14) * math.sin(2 * math.pi * (48 + 60 * math.exp(-t * 30)) * t)

    # Pad chords follow the cuts: A minor, F, C, G, A minor, F, C.
    for start, end, notes in [(0, 4, (110, 130.8, 164.8)), (4, 8, (87.3, 110, 130.8)), (10.5, 16, (130.8, 164.8, 196)),
                              (16, 20, (98, 123.5, 146.8)), (20, 22.5, (110, 130.8, 164.8)),
                              (22.5, 24.5, (87.3, 130.8, 174.6)), (24.5, LENGTH, (130.8, 196, 261.6))]:
        for index, freq in enumerate(notes):
            add(start, end - start + 0.4, tone(freq, 0.09, 0.6, 0.9, 0.15), (index - 1) * 0.4)
        if 4 <= start < 22.5:
            step = 0.3125
            for n in range(int((end - start) / step)):
                add(start + n * step, 0.45, pluck(notes[(0, 1, 2, 1)[n % 4]] * 4, 0.07), 0.5 if n % 2 else -0.5)

    for n in range(int((22.5 - 10.5) / 0.625)):
        add(10.5 + n * 0.625, 0.4, thump(0.3))

    # Jump drive: rising noise and sweep, then a boom on arrival.
    add(8.0, 2.5, noise(0.5, lambda t, s: (t / s) ** 2, 0.25))
    add(8.0, 2.5, lambda t, s: 0.12 * (t / s) * math.sin(2 * math.pi * (90 * t + 170 * t * t)))
    add(10.5, 1.6, thump(0.9))
    add(10.5, 1.2, noise(0.6, lambda t, s: math.exp(-t * 4), 0.08))
    # Machine landing and ore pops (frames 326, 344, 362, 376).
    add(325 / FPS, 0.8, thump(0.7))
    add(325 / FPS, 0.3, noise(0.5, lambda t, s: math.exp(-t * 18), 0.6))
    for frame in (343, 361, 375):
        add(frame / FPS, 0.3, pluck(1320, 0.16, 16), 0.3)
    add(16.0, 4.0, noise(0.16, lambda t, s: min(1, t * 3) * min(1, (s - t) * 3), 0.04))
    for index, freq in enumerate((523, 659, 784, 1047, 1319)):
        add(20.5 + index * 0.22, 1.2, pluck(freq, 0.18, 4), (index - 2) * 0.3)

    peak = max(max(map(abs, left)), max(map(abs, right)))
    fade = RATE * 1.5
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(2)
        out.setsampwidth(2)
        out.setframerate(RATE)
        frames = bytearray()
        for i, (a, b) in enumerate(zip(left, right)):
            gain = 0.89 / peak * min(1, (len(left) - i) / fade) * 32767
            frames += struct.pack('<hh', int(a * gain), int(b * gain))
        out.writeframes(bytes(frames))


def compose(work, target):
    # Lift the grey mid-tones but keep the sky dark; captions are drawn on top afterwards.
    filters = ["curves=all='0/0 0.1/0.11 0.4/0.66 0.7/0.9 1/1'",
               'fade=t=in:st=0:d=0.6', 'fade=t=out:st=%.2f:d=0.8' % (LENGTH - 0.8)]
    for index, (start, end, size, y, text) in enumerate(CAPTIONS):
        file = work / ('caption%d.txt' % index)
        file.write_text(text, encoding='utf-8')
        filters.append("drawtext=fontfile=%s:textfile=%s:fontsize=%d:fontcolor=white:box=1:boxcolor=0x101428@0.72:"
                       "boxborderw=14:x=(w-text_w)/2:y=%s:enable='between(t,%.2f,%.2f)'"
                       % (FONT, file, size, y, start, end))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', str(FPS), '-i', str(work / 'frames/f%04d.png'),
                    '-i', str(work / 'sound.wav'), '-vf', ','.join(filters), '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                    '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest', str(target)],
                   check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--work', required=True, type=Path)
    parser.add_argument('--skip-render', action='store_true')
    args = parser.parse_args()
    work = args.work.resolve()
    (work / 'frames').mkdir(parents=True, exist_ok=True)
    if not args.skip_render:
        render(work / 'frames')
    rendered = sum(complete(image) for image in (work / 'frames').glob('f*.png'))
    if rendered != FRAMES:
        raise SystemExit('expected %d frames, found %d' % (FRAMES, rendered))
    soundtrack(work / 'sound.wav')
    target = work / 'space_idle_botanist_greybox.mp4'
    compose(work, target)
    print('wrote', target)


if __name__ == '__main__':
    main()
