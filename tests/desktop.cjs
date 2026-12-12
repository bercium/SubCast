// Exercise the installed extension in a fresh VLC data directory on macOS/Linux.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { locations, systemFFmpeg } = require('../src/platform.cjs')

if (!['linux', 'darwin'].includes(process.platform)) throw Error('Use overlay.py and seek.py on Windows.')
const mac = process.platform === 'darwin'
const vlc = mac ? '/Applications/VLC.app/Contents/MacOS/VLC' : '/usr/bin/vlc'
const root = path.resolve(__dirname, '..')
const output = path.join(root, 'test-output')
fs.mkdirSync(output, { recursive: true })
const dir = fs.mkdtempSync(path.join(output, "SubCast's test "))
const video = path.join(dir, 'Čas [one], two.mp4')
const sub = video.replace(/mp4$/, 'srt')
const env = { ...process.env, HOME: dir, XDG_DATA_HOME: path.join(dir, 'data'),
  XDG_CONFIG_HOME: path.join(dir, 'config'), XDG_CACHE_HOME: path.join(dir, 'cache'),
  SUBCAST_TEST_INSTALLED: '1', SUBCAST_TEST_CASE: 'desktop', SUBCAST_TEST_PATH: sub, SUBCAST_TEST_DIR: dir }
delete env.SUBCAST_BASE
const { local, extension } = locations(process.platform, env)
const install = (...args) => execFileSync(process.execPath, ['src/install.cjs', ...args],
  { env, cwd: root, stdio: 'inherit' })
const ff = systemFFmpeg()
install()
install()
assert.ok(fs.existsSync(extension))
const intf = path.join(local, '../lua/intf')
fs.mkdirSync(intf, { recursive: true })
fs.copyFileSync(path.join(__dirname, 'check.lua'), path.join(intf, 'subcast_check.lua'))
execFileSync(ff, ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=320x180:d=15',
  '-f', 'lavfi', '-i', 'sine=440:r=48000:d=15', '-c:v', 'libx264', '-c:a', 'aac', video])
fs.writeFileSync(sub, '1\n00:00:00,000 --> 00:00:04,500\nSubtitle test\n\n')
// Simulate a desktop's restricted PATH. Local video output is unnecessary
// here. Check the encoded stream itself instead of a hardware preview.
execFileSync(vlc, ['--ignore-config', '-I', 'luaintf', '--lua-intf=subcast_check',
  '--no-metadata-network-access', '--no-sub-autodetect-file', '--no-video', '--aout=dummy',
  '--play-and-exit', video], { env: { ...env, PATH: '/usr/bin:/bin' }, cwd: dir,
  stdio: 'inherit', timeout: 45000, killSignal: 'SIGKILL' })
for (const name of ['0.ts', '3200.ts']) {
  const clip = path.join(dir, name)
  const frame = execFileSync(ff, ['-v', 'error', '-i', clip, '-ss', '0.8', '-frames:v', '1',
    '-pix_fmt', 'gray', '-f', 'rawvideo', '-'])
  assert.equal(frame.length, 320 * 180)
  assert.equal(frame.some(x => x > 150), name === '0.ts', 'Unexpected caption in ' + name)
  execFileSync(ff, ['-v', 'error', '-i', clip, '-map', '0:a:0', '-f', 'null', '-'])
}
install('--remove')
assert.ok(!fs.existsSync(extension) && !fs.existsSync(local))
console.log('Installed VLC extension produced video, audio and a live subtitle timing change.')
