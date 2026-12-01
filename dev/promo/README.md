# Promo video builder

Generates the Bilibili promo film, its cover and the submission copy. Everything
is produced from source — slides from HTML, narration from a neural voice, music
from a synthesiser — so the whole thing can be regenerated when the plugin
changes.

Output lands in `other_video/`, which is **gitignored**: the film is a 30 MB
binary and does not belong in the repository.

## What gets produced

| File | What it is |
|---|---|
| `other_video/文件填写工作台-B站宣传片.mp4` | 1920×1080, 30 fps, ~90 s, H.264 + AAC, −15 LUFS |
| `other_video/B站封面.png` | 1920×1080 cover |
| `other_video/B站投稿简介.docx` | title, description, tags, chapters, pre-flight checklist |

## Requirements

The build needs two helpers that are downloaded once into `dev/out/tools`
(gitignored), plus a browser and Python:

```powershell
mkdir dev\out\tools
cd dev\out\tools
npm init -y
npm install ffmpeg-static msedge-tts     # ffmpeg 6.x (xfade) + neural TTS client
```

- **Chrome or Edge** — renders each scene to a still. The build looks in the
  standard install locations.
- **Python with numpy and python-docx** — music synthesis and the `.docx`. Point
  `DSH_PYTHON` at the interpreter if `python` on `PATH` is not the one with those
  packages.
- The narration is synthesised with **Edge neural TTS**, so the build needs
  network access on first run.

## Usage

```powershell
$env:DSH_PYTHON = 'C:\Users\<you>\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'

node dev\promo\build.mjs                      # full film (~3 min)
node dev\promo\build.mjs --stills             # scene PNGs only, for layout review
node dev\promo\build.mjs --only=hook,profile  # a subset, while iterating
node dev\promo\build.mjs --skip-audio         # picture only
node dev\promo\make-cover.mjs                 # cover
python dev\promo\make-description.py other_video\B站投稿简介.docx
```

## How it fits together

- `scenes.mjs` — the script: one entry per shot with the spoken line (also burned
  in as a subtitle), the headline, and an HTML mockup of the real workbench. Edit
  the copy here.
- `build.mjs` — renders stills, synthesises narration, measures each line to time
  the shot, generates the music, then assembles with `xfade` crossfades and
  normalises loudness.
- `make-bgm.py` — additive synthesis (Am7–Fmaj7–Cmaj7–G6 pad, music-box arpeggio,
  soft bass) as a seamless loop. Written from scratch, so there is no music
  licensing question.
- `make-cover.mjs` — the thumbnail, drawn with the plugin's palette.
- `make-description.py` — the submission copy as `.docx`.

## Notes

- Scene copy is deliberately one sentence per shot: the video is 90 seconds and
  every line is also a subtitle, because most Bilibili viewers watch muted.
- The music sits about 12 dB under the narration.
- Re-running is deterministic apart from the neural voice, which can vary
  slightly between calls.
