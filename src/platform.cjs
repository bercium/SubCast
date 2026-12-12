// SPDX-License-Identifier: GPL-3.0-or-later
// Install-time paths. VLC launched from a desktop may have a minimal PATH.
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

function locations(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    return { local: path.win32.join(env.LOCALAPPDATA, 'SubCast'),
      extension: path.win32.join(env.APPDATA, 'vlc/lua/extensions/subcast.lua') }
  }
  if (!['darwin', 'linux'].includes(platform)) throw Error('Expected Windows, macOS or Linux.')
  if (!env.HOME?.startsWith('/')) throw Error('Expected an absolute HOME directory.')
  const data = platform === 'darwin'
    ? path.posix.join(env.HOME, 'Library/Application Support/org.videolan.vlc')
    : path.posix.join(env.XDG_DATA_HOME || path.posix.join(env.HOME, '.local/share'), 'vlc')
  if (!data.startsWith('/')) throw Error('XDG_DATA_HOME must be an absolute path.')
  return { local: path.posix.join(data, 'subcast'),
    extension: path.posix.join(data, 'lua/extensions/subcast.lua') }
}

function systemFFmpeg() {
  const dirs = (process.env.PATH || '').split(':').filter(dir => dir.startsWith('/'))
  if (process.platform === 'darwin') {
    dirs.unshift('/opt/homebrew/opt/ffmpeg-full/bin', '/usr/local/opt/ffmpeg-full/bin')
  }
  const candidates = process.env.SUBCAST_FFMPEG ? [process.env.SUBCAST_FFMPEG]
    : [...new Set(dirs.map(dir => path.join(dir, 'ffmpeg')))]
  for (const exe of candidates) {
    if (!path.isAbsolute(exe) || !fs.existsSync(exe)) continue
    // Probe the actual filters and codecs before modifying the VLC profile.
    const result = spawnSync(exe, ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i',
      'color=s=128x96:d=0.1', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', 'subtitles=sample/SubCast.srt', '-t', '0.1', '-c:v', 'libx264',
      '-c:a', 'aac', '-bsf:a', 'noise=drop=eq(n\\,0)', '-f', 'mpegts', 'pipe:1'],
    { cwd: path.join(__dirname, '..'), timeout: 15000 })
    if (result.status === 0 && result.stdout.length) return exe
  }
  throw Error('Install FFmpeg with libass (subtitles), libx264 and AAC. On macOS use brew install ffmpeg-full. Set SUBCAST_FFMPEG to its absolute path if needed.')
}

// Only installer-resolved executable paths are embedded. Forward arguments as
// separate words even when the profile contains spaces or shell punctuation.
function launcher(node, ffmpeg) {
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'"
  return Buffer.from('export SUBCAST_FFMPEG=' + quote(ffmpeg) + '\nexec ' + quote(node) + ' "$@"\n')
}

module.exports = { locations, systemFFmpeg, launcher }
