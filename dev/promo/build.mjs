/**
 * Build the Bilibili promo video: scenes → PNG, narration → neural TTS, music →
 * generated WAV, then ffmpeg assembles a 1080p MP4 with crossfades.
 *
 * Usage: node dev/promo/build.mjs [--only=hook,profile] [--skip-audio]
 *
 * Requires the helper tools installed under dev/out/tools (see README of this
 * folder note in the console output): @ffmpeg-installer/win32-x64 and msedge-tts.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import https from 'node:https'

import { SCENES, SCENE_CSS, PALETTE } from './scenes.mjs'

const ROOT = resolve('.')
const WORK = join(ROOT, 'dev/out/promo')
const TOOLS = join(ROOT, 'dev/out/tools/node_modules')
const FFMPEG_CANDIDATES = [
  // ffmpeg-static ships a current build; the @ffmpeg-installer one is from 2018 and
  // has no xfade filter, which the crossfades need.
  join(TOOLS, 'ffmpeg-static/ffmpeg.exe'),
  join(TOOLS, '@ffmpeg-installer/win32-x64/ffmpeg.exe'),
]
const FFMPEG = FFMPEG_CANDIDATES.find(candidate => existsSync(candidate))
const OUTPUT_DIR = join(ROOT, 'other_video')
const OUTPUT = join(OUTPUT_DIR, '文件填写工作台-B站宣传片.mp4')

const require = createRequire(join(ROOT, 'dev/out/tools/'))
const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find(path => existsSync(path))

const WIDTH = 1920
const HEIGHT = 1080
const RENDER_SCALE = 1.25 // extra pixels for the Ken Burns move
const FPS = 30
const CROSSFADE = 0.5
const LEAD_IN = 0.55 // silence before the line starts, so it does not feel clipped
const TAIL = 0.85
const VOICE = 'zh-CN-YunxiNeural'
const RATE = '+8%'
const BGM_LEVEL = 0.16

const onlyArg = process.argv.find(arg => arg.startsWith('--only='))
const ONLY = onlyArg === undefined ? null : onlyArg.slice('--only='.length).split(',').map(value => value.trim())
const SKIP_AUDIO = process.argv.includes('--skip-audio')

const scenes = ONLY === null ? SCENES : SCENES.filter(scene => ONLY.includes(scene.id))
if (scenes.length === 0) throw new Error('no scenes selected')
if (CHROME === undefined) throw new Error('Chrome or Edge is required to render scenes')
if (FFMPEG === undefined) throw new Error('no ffmpeg found; install ffmpeg-static under dev/out/tools')

function run(command, args, options = {}) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...options })
}

function log(message) {
  console.log(message)
}

// ---------------------------------------------------------------- scene render

function sceneHtml(scene, index) {
  const progress = ((index + 1) / scenes.length) * 100
  const headline = scene.headline
  return `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><style>${SCENE_CSS}
  .shot--hook .doc { transform: scale(.98); }
  </style></head><body>
  <div class="topline"></div>
  <div class="head">
    <span class="kicker">${scene.kicker}</span>
    <h1>${headline}</h1>
    <div class="rule"></div>
    ${scene.aside ?? ''}
  </div>
  ${scene.brandmark === true ? '<div class="brandmark"><b>文件填写工作台</b>DeepSeek Harness 插件</div>' : ''}
  ${scene.art}
  <div class="sub">${scene.narration}</div>
  <div class="prog" style="width:${progress}%"></div>
  </body></html>`
}

function renderScene(scene, index) {
  const htmlPath = join(WORK, `scene-${index}.html`)
  const pngPath = join(WORK, `scene-${index}.png`)
  writeFileSync(htmlPath, sceneHtml(scene, index))
  run(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--force-device-scale-factor=${RENDER_SCALE}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--default-background-color=00000000',
    `--screenshot=${pngPath}`,
    htmlPath,
  ], { stdio: 'ignore', timeout: 120_000 })
  if (!existsSync(pngPath)) throw new Error(`scene ${scene.id} did not render`)
  return pngPath
}

// ----------------------------------------------------------------------- audio

function ffprobeDuration(file) {
  try {
    run(FFMPEG, ['-hide_banner', '-i', file])
    return 0
  } catch (error) {
    const text = String(error.stderr ?? '')
    const match = /Duration: (\d+):(\d+):(\d+\.\d+)/.exec(text)
    return match === null ? 0 : Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
  }
}

async function synthesise(text, outDir) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts')
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const tts = new MsEdgeTTS()
  await tts.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { rate: RATE })
  await tts.toFile(outDir, text)
  try { tts.close() } catch { /* socket already closed */ }
  const files = readdirSync(outDir).filter(name => name.endsWith('.mp3') || name.endsWith('.webm'))
  if (files.length === 0) throw new Error('TTS produced no audio')
  return join(outDir, files[0])
}

// ------------------------------------------------------------------ video build

function buildSilentVideo(scenePngs, durations) {
  const clipsDir = join(WORK, 'clips')
  rmSync(clipsDir, { recursive: true, force: true })
  mkdirSync(clipsDir, { recursive: true })

  const clips = scenePngs.map((png, index) => {
    const frames = Math.round(durations[index] * FPS)
    const clip = join(clipsDir, `clip-${index}.mp4`)
    const zoom = `zoompan=z='min(1+${(0.06 / frames).toFixed(8)}*on,1.06)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS}`
    run(FFMPEG, [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-i', png,
      '-vf', zoom,
      '-frames:v', String(frames),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
      '-pix_fmt', 'yuv420p',
      clip,
    ])
    return clip
  })

  if (clips.length === 1) return clips[0]

  // Chain every clip through xfade, keeping the offsets in step.
  const args = ['-y', '-hide_banner', '-loglevel', 'error']
  for (const clip of clips) args.push('-i', clip)
  const parts = []
  let offset = 0
  let previous = '[0:v]'
  for (let index = 1; index < clips.length; index += 1) {
    offset += durations[index - 1] - CROSSFADE
    const label = index === clips.length - 1 ? '[vout]' : `[v${index}]`
    parts.push(`${previous}[${index}:v]xfade=transition=fade:duration=${CROSSFADE}:offset=${offset.toFixed(3)}${label}`)
    previous = label
  }
  const silent = join(WORK, 'silent.mp4')
  args.push('-filter_complex', parts.join(';'), '-map', '[vout]',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', silent)
  run(FFMPEG, args)
  return silent
}

function buildAudio(sceneStarts, voFiles, total) {
  const bgm = join(WORK, 'bgm.wav')
  const python = process.env.DSH_PYTHON || 'python'
  run(python, [join(ROOT, 'dev/promo/make-bgm.py'), bgm, String(total + 1)], {
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  })

  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', bgm]
  for (const file of voFiles) args.push('-i', file)

  const parts = []
  const mixes = []
  // Background bed: quiet, faded at both ends so it never clicks.
  parts.push(`[0:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${BGM_LEVEL},afade=t=in:st=0:d=2.5,afade=t=out:st=${(total - 3.5).toFixed(2)}:d=3.5[bed]`)
  mixes.push('[bed]')
  voFiles.forEach((_, index) => {
    const delay = Math.round((sceneStarts[index] + LEAD_IN) * 1000)
    parts.push(`[${index + 1}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=${delay}|${delay},volume=1.0[vo${index}]`)
    mixes.push(`[vo${index}]`)
  })
  parts.push(`${mixes.join('')}amix=inputs=${mixes.length}:duration=longest:normalize=0,alimiter=limit=0.95[aout]`)

  const mixed = join(WORK, 'audio.wav')
  args.push('-filter_complex', parts.join(';'), '-map', '[aout]', '-t', String(total), '-c:a', 'pcm_s16le', mixed)
  run(FFMPEG, args)
  return mixed
}

/** Bring the finished mix to the loudness web players expect (about -15 LUFS). */
function normalise(target) {
  const temp = target.replace(/\.mp4$/, '._norm.mp4')
  run(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', target,
    '-af', 'loudnorm=I=-15:TP=-1.5:LRA=9',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100',
    '-movflags', '+faststart',
    temp,
  ])
  rmSync(target, { force: true })
  renameSync(temp, target)
}

function mux(video, audio, target) {
  run(FFMPEG, [
    '-y', '-hide_banner', '-loglevel', 'error',
    '-i', video, '-i', audio,
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100',
    '-shortest', '-movflags', '+faststart',
    target,
  ])
}

// ------------------------------------------------------------------------ main

async function main() {
  rmSync(WORK, { recursive: true, force: true })
  mkdirSync(WORK, { recursive: true })
  mkdirSync(OUTPUT_DIR, { recursive: true })

  log(`scenes: ${scenes.map(scene => scene.id).join(' → ')}`)

  if (process.argv.includes('--stills')) {
    scenes.forEach((scene, index) => {
      const png = renderScene(scene, index)
      log(`  still ${scene.id} -> ${png}`)
    })
    process.exit(0)
  }

  const pngs = scenes.map((scene, index) => {
    const png = renderScene(scene, index)
    log(`  rendered ${scene.id}`)
    return png
  })

  let voFiles = scenes.map(() => null)
  let voDurations = scenes.map(() => 0)
  if (!SKIP_AUDIO) {
    for (const [index, scene] of scenes.entries()) {
      const file = await synthesise(scene.narration, join(WORK, `vo-${index}`))
      voFiles[index] = file
      voDurations[index] = ffprobeDuration(file)
      log(`  voice ${scene.id}: ${voDurations[index].toFixed(2)}s`)
    }
  } else {
    voDurations = scenes.map(() => 6)
  }

  const durations = voDurations.map(seconds => Number((seconds + LEAD_IN + TAIL).toFixed(3)))
  const starts = []
  let cursor = 0
  for (let index = 0; index < durations.length; index += 1) {
    starts.push(Number(cursor.toFixed(3)))
    cursor += durations[index] - (index === durations.length - 1 ? 0 : CROSSFADE)
  }
  const total = Number((durations.reduce((sum, value) => sum + value, 0) - CROSSFADE * (durations.length - 1)).toFixed(3))
  log(`total: ${total.toFixed(2)}s`)

  const silent = buildSilentVideo(pngs, durations)
  log('  video assembled')

  if (SKIP_AUDIO) {
    run(FFMPEG, ['-y', '-hide_banner', '-loglevel', 'error', '-i', silent, '-c:v', 'copy', '-movflags', '+faststart', OUTPUT])
  } else {
    const audio = buildAudio(starts, voFiles, total)
    log('  audio mixed')
    mux(silent, audio, OUTPUT)
    normalise(OUTPUT)
    log('  loudness normalised to -15 LUFS')
  }

  const size = statSync(OUTPUT).size
  log(`done: ${OUTPUT} (${(size / 1024 / 1024).toFixed(2)} MB, ${ffprobeDuration(OUTPUT).toFixed(2)}s)`)
  // The Edge TTS client keeps sockets alive; exit rather than hang.
  process.exit(0)
}

main().catch(error => {
  console.error('BUILD FAILED:', error.message)
  if (error.stderr) console.error(String(error.stderr).slice(0, 2000))
  process.exit(1)
})
