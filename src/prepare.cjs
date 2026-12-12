// SPDX-License-Identifier: GPL-3.0-or-later
// Fetch dependencies in the checkout. Never install a global package.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { systemFFmpeg } = require('./platform.cjs')
const root = path.resolve(__dirname, '..')
const archive = 'imageio_ffmpeg-0.6.0-py3-none-win_amd64.whl'
const url = 'https://files.pythonhosted.org/packages/2c/c6/fa760e12a2483469e2bf5058c5faff664acf66cadb4df2ad6205b016a73d/' + archive
const wheelHash = '02fa47c83703c37df6bfe4896aab339013f62bf02c5ebf2dce6da56af04ffc0a'
const exeHash = '2ce797a0f88d7f067180338fb227f7b1928ea727bd9a4d7a1d022f7c52af71a3'
const member = 'imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v7.1.exe'

function verify(file, expected) {
  if (createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== expected) {
    throw Error('Checksum mismatch. Inspect the file before retrying: ' + file)
  }
}

function windowsFFmpeg() {
  const bin = name => path.join(process.env.SystemRoot, 'System32', name + '.exe')
  const target = 'tools/ffmpeg.exe'
  if (!fs.existsSync(target)) {
    const wheel = path.join('build', archive)
    fs.mkdirSync('build', { recursive: true })
    if (!fs.existsSync(wheel)) {
      console.log('Downloading the Windows FFmpeg package from PyPI...')
      const tmp = fs.mkdtempSync(path.join('build', 'download-'))
      const download = path.join(tmp, archive)
      execFileSync(bin('curl'), ['-q', '--fail', '--location', '--proto', '=https',
        '--retry', '2', '--output', download, url], { stdio: 'inherit' })
      verify(download, wheelHash)
      fs.renameSync(download, wheel)
      fs.rmdirSync(tmp)
    }
    verify(wheel, wheelHash)
    const extracted = fs.mkdtempSync(path.join('build', 'extract-'))
    execFileSync(bin('tar'), ['-xf', wheel, '-C', extracted, member], { stdio: 'inherit' })
    const binary = path.join(extracted, member)
    verify(binary, exeHash)
    fs.mkdirSync('tools', { recursive: true })
    fs.copyFileSync(binary, target, fs.constants.COPYFILE_EXCL)
    fs.unlinkSync(binary)
    fs.rmdirSync(path.dirname(binary))
    fs.rmdirSync(path.join(extracted, 'imageio_ffmpeg'))
    fs.rmdirSync(extracted)
  }
  verify(target, exeHash)
  return path.resolve(target)
}

function prepare() {
  const windows = process.platform === 'win32'
  if (!['win32', 'linux', 'darwin'].includes(process.platform) ||
      (windows && process.arch !== 'x64') || Number(process.versions.node.split('.')[0]) < 20) {
    throw Error('Use Node.js 20 or newer on Windows x64, macOS or Linux.')
  }
  process.chdir(root)
  const target = windows ? windowsFFmpeg() : systemFFmpeg()
  if (!fs.existsSync('node_modules/multicast-dns/index.js')) {
    if (fs.existsSync('node_modules') && fs.readdirSync('node_modules').length) {
      throw Error('Incomplete node_modules. Use a fresh checkout or run npm ci --ignore-scripts in this project.')
    }
    console.log('Installing local discovery dependencies from the lock file...')
    const args = ['ci', '--ignore-scripts', '--no-audit', '--no-fund']
    if (windows) args.unshift(path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'))
    execFileSync(windows ? process.execPath : 'npm', args, { stdio: 'inherit' })
  }
  const demo = 'sample/SubCast.mp4'
  if (!fs.existsSync(demo) && fs.existsSync('sample/SubCast.srt')) {
    console.log('Generating the one-minute silent demo locally...')
    execFileSync(target, ['-nostdin', '-n', '-v', 'error',
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=25:duration=60',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', '60',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', demo], {stdio: 'inherit'})
  }
  return target
}

module.exports = prepare
if (require.main === module) {
  try { prepare() } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
