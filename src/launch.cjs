// Keep external subtitle cues on the video timeline. Only serve VLC on loopback.
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes } = require('node:crypto')
const { spawn, spawnSync, fork } = require('node:child_process')
const http = require('node:http')
const { Transform } = require('node:stream')
const root = path.join(__dirname, '..')
const vlc = path.join(root, 'runtime/vlc.exe')
const windows = process.platform === 'win32'
const ffmpeg = windows ? path.join(root, 'tools/ffmpeg.exe') : process.env.SUBCAST_FFMPEG
// 150 full AAC frames at 48 kHz. Exclude the encoder priming packet so
// adjacent sections never overlap.
const segmentMs = 3200
const validDelay = value => /^-?\d{1,7}$/.test(value) && Math.abs(Number(value)) <= 3600000
const workers = new Set()
const videos = /\.(mp4|mov|avi|m4v|mkv|webm|ts|m2ts|mpg|mpeg|wmv)$/i

// VLC 3 reports user-added tracks in spu-es alongside embedded tracks. Only
// the latter survive reopening the local movie for the Chromecast output.
function subtitleCount(url, res) {
  const file = url.searchParams.get('video')
  let count = 'unknown'
  if (mediaFile(file, videos)) {
    const info = spawnSync(ffmpeg, ['-nostdin', '-hide_banner', '-protocol_whitelist', 'file',
      '-i', file], { windowsHide: true, encoding: 'utf8', timeout: 3500 })
    if (!info.error && /Stream #0:\d+.*: Video:/.test(info.stderr)) {
      count = String((info.stderr.match(/^\s*Stream #0:\d+.*: Subtitle:/gm) || []).length)
    }
  }
  res.writeHead(200, { 'Content-Type': 'text/plain', 'Connection': 'close',
    'Content-Length': count.length }).end(count)
}

// A fixed picker command. The chosen filename only travels over stdout.
function pickerCommand() {
  const title = 'Choose subtitles for SubCast'
  if (process.platform === 'darwin') {
    return ['/usr/bin/osascript', ['-e',
      'try\nreturn POSIX path of (choose file with prompt "' + title + '")\non error number -128\nreturn ""\nend try']]
  }
  if (!windows) {
    if (fs.existsSync('/usr/bin/zenity')) {
      return ['/usr/bin/zenity', ['--file-selection', '--title=' + title]]
    }
    return ['/usr/bin/kdialog', ['--title', title, '--getopenfilename']]
  }
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
    '$dialog.Title = "Choose subtitles for SubCast"',
    '$dialog.Filter = "Subtitle files|*.srt;*.ass;*.ssa;*.vtt"',
    '$dialog.Multiselect = $false',
    'if ($dialog.ShowDialog() -eq "OK") { [Console]::WriteLine($dialog.FileName) }',
    '$dialog.Dispose()'
  ].join('\n')
  const shell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  return [shell, ['-NoProfile', '-STA', '-Command', script]]
}

function pickSubtitle() {
  const [shell, args] = pickerCommand()
  const picker = spawn(shell, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
  const wake = setInterval(() => process.stdout.write('\n'), 2000)
  let selected = ''
  picker.stdout.setEncoding('utf8').on('data', chunk => { selected += chunk })
  picker.once('error', () => { process.exitCode = 1 })
  picker.once('close', code => {
    clearInterval(wake)
    const cancelled = process.platform === 'linux' && code === 1
    process.stdout.write(code !== 0 && !cancelled ? 'ERROR\n' : selected.trim() + '\n')
  })
}

function localPath(name, win = windows) {
  return typeof name === 'string' && (win ? /^[a-z]:[\\/]/i.test(name) : name.startsWith('/'))
}

function mediaFile(name, allowed) {
  return localPath(name) && allowed.test(name) &&
    fs.statSync(name, { throwIfNoEntry: false })?.isFile()
}

function readJob(url) {
  const file = url.searchParams.get('video')
  const sub = url.searchParams.get('sub')
  const audio = url.searchParams.get('audio')
  const start = url.searchParams.get('start')
  const delay = url.searchParams.get('delay') || '0'
  const length = url.searchParams.get('length') || '0'
  if (!mediaFile(file, videos) ||
      !mediaFile(sub, /\.(srt|ass|ssa|vtt)$/i) || !/^\d{1,3}$/.test(audio) ||
      !/^\d{1,7}$/.test(start) || !validDelay(delay) || !/^\d{1,8}$/.test(length)) throw Error('Invalid video or subtitle selection')
  return { file, sub, audio, start, delay: Number(delay), length: Number(length) }
}

// Each FFmpeg invocation starts its TS packet counters at zero. VLC reads
// consecutive sections as one transport stream, including the program tables.
function continuousPackets(counters) {
  let remainder = Buffer.alloc(0)
  return new Transform({
    transform(chunk, _, done) {
      const data = remainder.length ? Buffer.concat([remainder, chunk]) : chunk
      const end = data.length - data.length % 188
      for (let i = 0; i < end; i += 188) {
        if (data[i] !== 0x47) return done(Error('Invalid transport stream'))
        const pid = ((data[i + 1] & 31) << 8) | data[i + 2]
        if (pid === 8191) continue
        const flags = data[i + 3]
        if (flags & 0x10) counters[pid] = (counters[pid] + 1) & 15
        data[i + 3] = (flags & 0xf0) | counters[pid]
      }
      remainder = data.subarray(end)
      done(null, data.subarray(0, end))
    }
  })
}

function stream({ file, sub, audio, start, delay, counters }, res, duration) {
  // Escape both FFmpeg option and filtergraph syntax. No shell is involved.
  const filename = (windows ? sub.replaceAll('\\', '/') : sub).replace(/[\\':]/g, '\\$&')
    .replace(/[\\'\[\],;]/g, '\\$&')
  // Keep the original timestamps for subtitle rendering when resuming.
  const filter = delay
    ? 'settb=AVTB,setpts=PTS-(' + delay*1000 + '),subtitles=filename=' + filename +
      ',setpts=PTS+(' + delay*1000 + ')'
    : 'subtitles=filename=' + filename
  const child = spawn(ffmpeg, ['-nostdin', '-loglevel', 'error',
    '-protocol_whitelist', 'file', '-copyts', '-start_at_zero', '-ss', start, '-i', file,
    '-map', '0:v:0', '-map', '0:a:' + audio + '?', '-vf', filter,
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
    '-pix_fmt', 'yuv420p', '-crf', '21', '-maxrate', '8M', '-bufsize', '12M',
    '-g', '60', '-c:a', 'aac', '-ac', '2', '-b:a', '192k',
    ...(duration ? ['-to', String(Number(start) + duration), '-ar', '48000',
      // Announce each section to VLC's metadata listener (5-bit PSI version).
      '-tables_version', String(Math.round(Number(start) * 1000 / segmentMs) % 32),
      '-metadata', 'service_provider=SubCast', '-metadata', 'service_name=SubCast',
      '-bsf:a', 'noise=drop=eq(n\\,0)',
      '-muxdelay', '0', '-output_ts_offset', '1.4', '-pes_payload_size', '0']
      : ['-output_ts_offset', '-' + start]),
    '-f', 'mpegts', 'pipe:1'],
  { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  workers.add(child)
  child.once('error', () => res.destroy())
  child.once('close', () => workers.delete(child))
  res.once('close', () => { if (child.exitCode === null) child.kill() })
  res.writeHead(200, { 'Content-Type': 'video/mp2t', 'Connection': 'close' })
  if (counters) {
    const packets = continuousPackets(counters)
    packets.once('error', () => res.destroy())
    let bytes = 0
    packets.on('data', data => { bytes += data.length })
    packets.once('end', () => { counters.bytes = bytes })
    child.stdout.pipe(packets).pipe(res)
  } else child.stdout.pipe(res)
}

// The Lua extension runs the bootstrap synchronously. Return as soon as the
// worker is listening, without leaving any pipes to the VLC process open.
function bootstrap() {
  const worker = fork(__filename, ['--worker'], {
    detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  })
  const timer = setTimeout(() => worker.kill(), 3500)
  worker.once('exit', () => clearTimeout(timer))
  worker.once('message', address => {
    clearTimeout(timer)
    worker.disconnect()
    worker.unref()
    process.stdout.write(address)
  })
}

// A VOD playlist gives VLC's normal seek controls the complete timeline.
// Encode only requested sections. Each starts at an independent keyframe.
function playlist(length) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-PLAYLIST-TYPE:VOD',
    '#EXT-X-TARGETDURATION:' + Math.ceil(segmentMs / 1000), '#EXT-X-MEDIA-SEQUENCE:0']
  for (let ms = 0; ms < length; ms += segmentMs) {
    lines.push('#EXTINF:' + (Math.min(segmentMs, length - ms) / 1000).toFixed(3) + ',', ms + '.ts')
  }
  return lines.concat('#EXT-X-ENDLIST', '').join('\n')
}

function respond(res, body, type = 'text/plain') {
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store', 'Connection': 'close' }).end(body)
}

function createServer(standalone, ready) {
  const setup = '/' + randomBytes(32).toString('hex')
  const sessions = new Map()
  let timer
  function stop() {
    server.close()
    server.closeAllConnections()
    for (const child of workers) child.kill()
  }
  function idle(ms) {
    clearTimeout(timer)
    if (standalone) timer = setTimeout(stop, ms)
  }
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1')
      if (req.method !== 'GET') return res.writeHead(405).end()
      if (url.pathname === setup && (!standalone || !sessions.size)) {
        if (url.searchParams.has('inspect')) {
          if (standalone) res.once('finish', () => { clearTimeout(timer); server.close() })
          return subtitleCount(url, res)
        }
        const job = readJob(url)
        const token = randomBytes(32).toString('hex')
        if (sessions.size >= 8) sessions.delete(sessions.keys().next().value)
        sessions.set(token, job)
        return respond(res, '/' + token + (job.length ? '/movie.m3u8' : '/movie.ts'))
      }
      const [, key, name] = url.pathname.split('/')
      const job = sessions.get(key)
      if (!job) return res.writeHead(404).end()
      if (!job.length && name === 'movie.ts') {
        clearTimeout(timer)
        res.once('close', () => idle(2500))
        return stream(job, res)
      }
      if (!job.length) return res.writeHead(404).end()
      idle(process.env.SUBCAST_TEST_INSTALLED ? 30000 : 20 * 60 * 1000)
      if (name === 'movie.m3u8') return respond(res, playlist(job.length), 'application/vnd.apple.mpegurl')
      if (name === 'delay') {
        const value = url.searchParams.get('ms')
        if (validDelay(value)) job.delay = Number(value)
        return respond(res, job.delay + ',' + (job.anchor || 0))
      }
      if (!/^\d{1,8}\.ts$/.test(name)) return res.writeHead(404).end()
      const ms = parseInt(name, 10)
      if (ms % segmentMs || ms >= job.length) return res.writeHead(404).end()
      // VLC 3's Chromecast clock restarts at zero on an adaptive seek.
      // Remember the first segment fetched after each jump, not the last
      // one prefetched by the player.
      if (ms !== job.next) {
        job.anchor = ms
        job.counters = new Uint8Array(8192).fill(15)
        job.queue = []
      }
      job.next = ms + segmentMs
      // Allow three sections for startup, then follow playback. Read delay
      // when encoding begins so a queued request picks up a new G/H value.
      // VLC 3's Cast HTTP output waits for 512 KiB. Keep a margin for TS
      // overhead and very low bitrate scenes, including the silent demo.
      const now = performance.now()
      if (job.queue.length) job.queue.at(-1).bytes = job.counters.bytes || 0
      while (job.queue.length && job.queue[0].end <= now) job.queue.shift()
      const enough = job.queue.length >= 3 &&
        job.queue.reduce((sum, section) => sum + section.bytes, 0) >= 1024 * 1024
      const wait = enough ? Math.min(segmentMs, job.queue[0].end - now) : 0
      job.queue.push({end: (job.queue.at(-1)?.end || now) + segmentMs, bytes: 0})
      const counters = job.counters
      const pending = setTimeout(() => {
        if (res.destroyed) return
        if (job.counters !== counters) return res.destroy()
        stream({ ...job, start: String(ms / 1000) }, res, Math.min(segmentMs, job.length - ms) / 1000)
      }, wait)
      res.once('close', () => clearTimeout(pending))
    } catch { res.writeHead(400).end() }
  })
  server.listen(0, '127.0.0.1', () => {
    idle(30000)
    ready('http://127.0.0.1:' + server.address().port + setup, stop)
  })
}

function serveOneCast() {
  if (!process.send || !fs.existsSync(ffmpeg)) throw Error('Missing SubCast helper')
  createServer(true, address => process.send(address))
}

function start(args) {
  if (!fs.existsSync(path.join(root, 'runtime/portable/lua/extensions/subcast.lua')) ||
      !fs.existsSync(vlc) || !fs.existsSync(ffmpeg)) throw Error('SubCast is not prepared')
  createServer(false, (base, stop) => {
    const player = spawn(vlc, ['--no-one-instance', '--no-one-instance-when-started-from-file',
      '--no-qt-privacy-ask', '--no-qt-updates-notif', '--no-metadata-network-access',
      '--no-qt-recentplay', '--sout-spu', '--sout-chromecast-http-port=18010', ...args],
    { env: { ...process.env, VLC_PLUGIN_PATH: '', SUBCAST_BASE: base,
      SUBCAST_PICKER: __filename }, stdio: 'ignore' })
    function close(code) {
      stop()
      process.exitCode = code || 0
    }
    player.once('error', () => close(1))
    player.once('exit', close)
  })
}

module.exports = { playlist, continuousPackets, validDelay, localPath }

if (require.main === module) {
  if (process.argv[2] === '--serve') bootstrap()
  else if (process.argv[2] === '--worker') serveOneCast()
  else if (process.argv[2] === '--pick') pickSubtitle()
  else start(process.argv.slice(2))
}
