"""Rebuilds src/audio/sfx and public/music from the original CC0 downloads.

    python3 tools/sounds.py path/to/library

The library folder holds clones of the collections listed in CREDITS.md:
sfx (free-sfx-library), oga11 (opengameart-sound-effect-11), k (Kenney packs, unzipped) and freepd.
Needs ffmpeg, numpy and soundfile.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

LIB = Path(sys.argv[1])
ROOT = Path(__file__).resolve().parent.parent
SFX = ROOT / 'src/audio/sfx'
MUSIC = ROOT / 'public/music'
SR = 44100

LAV = 'sfx/sounds/lavender-cc0-sounds/'
SLIDE = LAV + 'bb - Slide Whistle (Aug 2021)/{}.wav'
MISC = LAV + '100-CC0-SFX/{}.ogg'
WET = LAV + '40-cc0-water-splash-slime-sfx/{}.ogg'
BEAST = LAV + '80-CC0-creature-SFX/{}.ogg'
AIR = LAV + 'Micro Pack - Organic Wooshes/{}.wav'
KIT = 'sfx/sounds/sfx-kit/{}.wav'
WHOOSH = 'sfx/sounds/barty-motion-graphics/{}.ogg'
UI = 'k/kenney_interface-sounds/Audio/{}.ogg'
HIT = 'k/kenney_impact-sounds/Audio/{}.ogg'


def jingle(kind, *numbers):
    folder = {'PIZZI': 'Pizzicato', 'SAX': 'Sax', 'STEEL': 'Steel'}[kind]
    return [f'{LAV}kenney_musicjingles/Audio/{folder} jingles/jingles_{kind}{n:02}.ogg' for n in numbers]


def pick(pattern, *names):
    return [pattern.format(n) for n in names]


# Name in the game: the recordings it chooses from, and the longest it may last.
EFFECTS = {
    'tick': (pick(UI, 'confirmation_001'), 1),
    'go': (jingle('STEEL', 10), 2),
    'lap': (jingle('STEEL', 8), 2),
    'final': (jingle('SAX', 10), 2),
    'win': (jingle('SAX', 15), 2),
    'finish': (jingle('STEEL', 13), 2),
    'lose': (jingle('SAX', 7), 2),
    'got': (jingle('PIZZI', 8, 10, 15), 1.5),
    'tier': (jingle('PIZZI', 4), 1),
    'coin': (pick(UI, 'glass_001'), 1),
    'hop': (pick(UI, 'drop_002', 'drop_003'), 1),
    'click': (pick(KIT, 'pops/pop-medium-in', 'pops/pop-medium-out'), 1),
    'spring': (pick(MISC, 'spring_01', 'spring_02', 'spring_05') + pick(KIT, 'bounce-spin-zoom/move-spring'), 1),
    'rise': (pick(SLIDE, 'Fast Rise', 'Quick Rise', 'Quick Rise 2'), 1),
    'trick': (pick(SLIDE, 'Fast Rise Fall', 'Fast Rise Fall 2', 'Quick Rise 2', 'Fast Fall Rise'), 1),
    'fall': (pick(SLIDE, 'Fast Drop', 'Fast Drop 2', 'Flutter Drop', 'Wobble Fall'), 1.3),
    'flood': (pick(SLIDE, 'Wobble Drop'), 1.6),
    'rescue': (pick(SLIDE, 'Slow Fall Rise', 'Wobble Rise'), 1.6),
    'zoom': (pick(KIT, 'bounce-spin-zoom/move-zoom-in'), 1),
    'whoosh': (pick(WHOOSH, 'transition/fs-683096-woosh', 'transition/fs-786514-swoosh-v2') + pick(AIR, 'Gentle Swish'), 1.2),
    'twirl': (pick(AIR, 'Twirl Smol 1', 'Twirl Smol 4', 'Twirl 2'), 1.2),
    'wall': (pick(HIT, 'impactWood_heavy_000', 'impactWood_heavy_002', 'impactPlank_medium_001', 'impactPlank_medium_003'), 1),
    'bump': (pick(HIT, 'impactPlate_light_000', 'impactPlate_light_002', 'impactTin_medium_001', 'impactTin_medium_003'), 1),
    'land': (pick(HIT, 'impactSoft_heavy_000', 'impactSoft_heavy_002', 'impactSoft_medium_001'), 1),
    'bonk': (pick(HIT, 'impactBell_heavy_000', 'impactBell_heavy_002', 'impactPunch_medium_001'), 1),
    'box': (pick(HIT, 'impactGlass_light_000', 'impactGlass_light_002', 'impactGlass_light_004'), 1),
    'pop': (pick(KIT, 'pops/pop-large-in', 'pops/pop-large-out', 'pops/pop-medium-bubble'), 1),
    'bubble': (pick(WET, 'bubble_01', 'bubble_02') + pick(KIT, 'pops/pop-large-bubble'), 1),
    'jelly': (pick(WET, 'slime_02', 'slime_03', 'slime_05', 'slime_09'), 1),
    'splash': (pick(WET, 'splash_01', 'splash_04', 'splash_05', 'splash_07'), 1.2),
    'toot': (jingle('SAX', 3, 13), 1),
    'copy': (pick(MISC, 'weird_03'), 1),
    'cheer': (pick(KIT, 'celebration/celebration-applause-big'), 4),
    'clap': (pick(KIT, 'celebration/celebration-applause-small'), 3),
    'confetti': (pick(KIT, 'celebration/celebration-confetti', 'celebration/celebration-fireworks'), 2.5),
    'happy': (pick(BEAST, 'cute_01', 'cute_03', 'cute_05', 'cute_07', 'cute_08', 'cute_09'), 1),
    'ouch': (pick(BEAST, 'hurt_03', 'hurt_05', 'cute_04', 'cute_02'), 1),
    'sad': (pick(BEAST, 'cute_06', 'cute_10'), 1),
    'gruffhappy': (pick(BEAST, 'troll_01', 'troll_03', 'grunt_02'), 1),
    'gruffouch': (pick(BEAST, 'hurt_04', 'grunt_04', 'misc_04'), 1),
    'gruffsad': (pick(BEAST, 'misc_09', 'troll_02'), 1),
}

RACING = 'oga11/racing-car-engine-sound-loops/'
SKID = LAV + 'MMRetroArcadeSoundsPack1_0_5/Vehicles/ogg/'
# Name: source recordings, seconds of loop, and whether each source already repeats cleanly.
LOOPS = {
    'engine-idle': ([RACING + 'loop_0.wav'], 3, True),
    'engine-low': ([RACING + 'loop_1_0.wav', RACING + 'loop_2_0.wav'], 3, True),
    'engine-high': ([RACING + 'loop_4_0.wav', RACING + 'loop_5_0.wav'], 3, True),
    'skid': ([SKID + 'Skid7.ogg', SKID + 'Skid5.ogg'], 3, False),
}

# File name: source, and seconds to keep (0 keeps it all).
SONGS = {
    'managing-mischief': ('Comedy/Managing Mischief', 0),
    'going-bananas': ('Comedy/Going Bananas', 0),
    'hillbilly-swing': ('World/Hillbilly Swing', 0),
    'take-the-ride': ('Comedy/Take the Ride', 165),
    'wakka-wakka': ('Comedy/Wakka Wakka', 0),
    'busybody': ('Comedy/Busybody', 0),
    'village-tarantella': ('World/Village Tarantella', 0),
    'pickled-pink': ('Upbeat/Pickled Pink', 0),
    'city-sunshine': ('Upbeat/City Sunshine', 0),
    'silly-boy': ('Comedy/Silly Boy', 0),
}


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(LIB / path), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def save(y, path, kbps=64):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1',
                    '-b:a', f'{kbps}k', str(path)], input=y.astype(np.float32).tobytes(), check=True)


def loudness(y, window=2205):
    """The loudest 50 ms, which is close to how loud a short sound seems."""
    power = np.convolve(y ** 2, np.ones(window) / window, 'same')
    return np.sqrt(power.max())


def level(y, target=0.2, peak=0.9):
    y = y - y.mean()
    return y * min(target / (loudness(y) + 1e-9), peak / (np.abs(y).max() + 1e-9))


def effect(name, sources, longest):
    for i, source in enumerate(sources):
        y = load(source)
        loud = np.where(np.sqrt(np.convolve(y ** 2, np.ones(220) / 220, 'same')) > np.abs(y).max() * 0.02)[0]
        y = y[max(0, loud[0] - 60):loud[-1] + 1][:int(longest * SR)].copy()
        fade = min(len(y) // 3, int(0.06 * SR))
        y[-fade:] *= np.linspace(1, 0, fade)
        y[:60] *= np.linspace(0, 1, 60)
        save(np.concatenate([level(y), np.zeros(400)]), SFX / f'{name}-{i}.mp3')


def loop(name, sources, seconds, cyclic):
    """Joins short pieces of the recordings, each lined up with the last, so the loop never sounds like a stutter."""
    rng = np.random.default_rng(7)
    grain, over, reach = int(0.2 * SR), int(0.05 * SR), int(0.03 * SR)
    ys = []
    for source in sources:
        y = load(source)
        y = np.tile(y, 3) if cyclic else y[int(0.12 * SR):-int(0.25 * SR)]
        ys.append(y / np.sqrt((y ** 2).mean()))
    rise = np.sin(np.linspace(0, np.pi / 2, over)) ** 2

    def best(tail, y, start):
        zone = y[start:start + reach + over]
        score = np.correlate(zone, tail, 'valid') / np.sqrt(np.convolve(zone ** 2, np.ones(over), 'valid') + 1e-9)
        return start + int(score.argmax())

    out = ys[0][:grain].copy()
    size = int(seconds * SR)
    while len(out) < size + grain:
        y = ys[rng.integers(len(ys))]
        at = best(out[-over:], y, rng.integers(0, len(y) - grain - reach - over))
        piece = y[at:at + grain]
        out[-over:] = out[-over:] * (1 - rise) + piece[:over] * rise
        out = np.concatenate([out, piece[over:]])
    # Close the circle: find where the end best matches the start, then blend.
    end = best(out[:over], out, size - reach)
    out[end:end + over] = out[end:end + over] * (1 - rise) + out[:over] * rise
    ring = np.concatenate([out[over:end], out[end:end + over]])
    ring = ring / np.sqrt((ring ** 2).mean()) * 0.2
    ring = np.tanh(ring * 1.2) / 1.2
    # A lead-in and tail let the browser loop inside the file, whatever padding its MP3 decoder adds.
    pad = int(0.2 * SR)
    save(np.concatenate([ring[-pad:], ring, ring[:pad]]), SFX / f'{name}.mp3', 80)
    return name, len(ring) / SR


def song(name, source, keep):
    path = str(LIB / 'freepd' / f'{source}.mp3')
    cut = f'atrim=0:{keep},afade=t=out:st={keep - 4}:d=4,' if keep else ''
    trim = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse'
    said = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-map', '0:a', '-af', 'loudnorm=I=-17:TP=-1.5:print_format=summary', '-f', 'null', '-'],
                          capture_output=True, text=True).stderr
    was = float(next(line for line in said.splitlines() if 'Input Integrated' in line).split()[2])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-map', '0:a', '-map_metadata', '-1',
                    '-af', f'{cut}{trim},volume={-17 - was}dB,alimiter=limit=0.85:level=0', '-ar', str(SR), '-b:a', '96k', str(MUSIC / f'{name}.mp3')], check=True)


if __name__ == '__main__':
    for folder in (SFX, MUSIC):
        folder.mkdir(parents=True, exist_ok=True)
        for old in folder.glob('*.mp3'):
            old.unlink()
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(effect, name, *spec) for name, spec in EFFECTS.items()]
        rings = [pool.submit(loop, name, *spec) for name, spec in LOOPS.items()]
        jobs += [pool.submit(song, name, *spec) for name, spec in SONGS.items()]
        for job in jobs:
            job.result()
        lengths = dict(r.result() for r in rings)
    (ROOT / 'src/audio/loops.json').write_text(json.dumps(lengths, indent=2) + '\n')
