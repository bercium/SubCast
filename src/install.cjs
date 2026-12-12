// Per-user deployment. Never write into the VLC application or edit preferences.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const project = path.resolve(__dirname, '..')
const { locations, launcher } = require('./platform.cjs')
const { local, extension } = locations()
const windows = process.platform === 'win32'
const manifest = path.join(local, 'installed.json')
const files = ['src/launch.cjs', 'src/discover.cjs', 'src/timing.srt', windows ? 'tools/ffmpeg.exe' : 'tools/run']
for (const [module, sources] of Object.entries({
  'multicast-dns': ['index.js'],
  'thunky': ['index.js'],
  '@leichtgewicht/ip-codec': ['index.cjs'],
  'dns-packet': ['classes.js', 'index.js', 'opcodes.js', 'optioncodes.js', 'rcodes.js', 'types.js']
})) {
  for (const file of [...sources, 'LICENSE', 'package.json']) files.push('node_modules/' + module + '/' + file)
}
files.push('src/subcast.lua') // Publish the menu entry last.

function destination(name) {
  return name === 'src/subcast.lua' ? extension : path.join(local, name)
}
function digest(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}
function setup(remove) {
  const ffmpeg = !remove && require('./prepare.cjs')()
  const run = !remove && !windows && launcher(process.execPath, ffmpeg)
  const previous = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {}
  const hashes = {}
  for (const name of files) {
    const target = destination(name)
    if (fs.existsSync(target) && (!previous[name] || digest(target) !== previous[name])) {
      throw Error('Preserving an existing or locally edited file. Check ' + target)
    }
    if (!remove) hashes[name] = name === 'tools/run'
      ? createHash('sha256').update(run).digest('hex') : digest(path.join(project, name))
  }
  if (remove) {
    if (!fs.existsSync(manifest)) throw Error('SubCast installation record not found.')
    const dirs = new Set()
    for (const name of [...files].reverse()) {
      const file = destination(name)
      if (previous[name] && fs.existsSync(file)) fs.unlinkSync(file)
      if (file !== extension) {
        for (let dir = path.dirname(file); dir !== local; dir = path.dirname(dir)) dirs.add(dir)
      }
    }
    fs.unlinkSync(manifest)
    for (const dir of [...dirs, local].sort((a,b) => b.length - a.length)) {
      if (fs.existsSync(dir) && !fs.readdirSync(dir).length) fs.rmdirSync(dir)
    }
    console.log('SubCast removed. Restart VLC to refresh its menu.')
    return
  }
  if (windows && hashes['tools/ffmpeg.exe'] !== '2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3') {
    throw Error('Unexpected FFmpeg binary. Check the project tools folder.')
  }
  for (const name of files) {
    const target = destination(name)
    if (previous[name] === hashes[name] && fs.existsSync(target)) continue
    fs.mkdirSync(path.dirname(target), { recursive: true })
    if (name === 'tools/run') fs.writeFileSync(target, run)
    else fs.copyFileSync(path.join(project, name), target)
    if (digest(target) !== hashes[name]) throw Error('Verification failed for ' + target)
  }
  fs.writeFileSync(manifest, JSON.stringify(hashes, null, 2))
  console.log('SubCast installed and verified.\n' + extension + '\n' + local)
  const menu = process.platform === 'darwin' ? 'VLC > Extensions' : 'View'
  console.log('Open VLC and choose ' + menu + ' > SubCast - Cast with subtitles. Restart VLC if already open.')
}
try {
  setup(process.argv[2] === '--remove')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
