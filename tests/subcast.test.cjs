const test = require('node:test')
const assert = require('node:assert/strict')
const { Readable } = require('node:stream')
const { playlist, validDelay, continuousPackets, localPath } = require('../src/launch.cjs')
const { locations, launcher } = require('../src/platform.cjs')
const discover = require('../src/discover.cjs')

test('install into the per-user VLC data directory for each desktop', () => {
  const home = { HOME: '/home/Some User' }
  assert.equal(locations('linux', home).extension, '/home/Some User/.local/share/vlc/lua/extensions/subcast.lua')
  assert.equal(locations('linux', { ...home, XDG_DATA_HOME: '/custom' }).local, '/custom/vlc/subcast')
  assert.throws(() => locations('linux', { ...home, XDG_DATA_HOME: 'relative' }))
  assert.equal(locations('darwin', home).extension,
    '/home/Some User/Library/Application Support/org.videolan.vlc/lua/extensions/subcast.lua')
  assert.deepEqual(locations('win32', { APPDATA: 'C:\\Roaming', LOCALAPPDATA: 'C:\\Local' }),
    { extension: 'C:\\Roaming\\vlc\\lua\\extensions\\subcast.lua', local: 'C:\\Local\\SubCast' })
})

test('accept only local absolute paths in the current OS syntax', () => {
  for (const win of [true, false]) {
    for (const path of ['movie.mp4', '../clip.srt', 'https://example.org/a.srt', null]) {
      assert.equal(localPath(path, win), false)
    }
    assert.equal(localPath("D:\\Video\\Jane's Movie.mp4", win), win)
    assert.equal(localPath('/Volumes/Film/Čas 1.srt', win), !win)
  }
})

test('generated launcher preserves literal arguments without relying on PATH',
  { skip: process.platform === 'win32' }, () => {
    const ff = "/Users/Jo's files/$(false) ffmpeg"
    const input = launcher(process.execPath, ff)
    const script = 'process.stdout.write(process.env.SUBCAST_FFMPEG + process.argv[1])'
    const output = require('node:child_process').execFileSync('/bin/sh',
      ['-s', '--', '-e', script, ' * $HOME'], { input, env: { PATH: '/missing' } })
    assert.equal(output.toString(), ff + ' * $HOME')
  })

test('a seekable playlist covers the full duration, including a partial last section', () => {
  const vod = playlist(7001)
  assert.deepEqual(vod.match(/^\d+\.ts$/gm), ['0.ts', '3200.ts', '6400.ts'])
  assert.match(vod, /#EXTINF:0\.601,\n6400.ts\n#EXT-X-ENDLIST/)
  assert.equal(playlist(6400).match(/#EXTINF/g).length, 2)
})

test('subtitle offsets accept signed milliseconds within one hour', () => {
  for (const n of ['-50','0','50','3600000','-3600000']) assert.ok(validDelay(n))
  for (const n of [null,'','1e3','1.5','-3600001','3600001','1&start=0']) assert.ok(!validDelay(n))
})

test('TS packet counters persist across sections and arbitrary pipe boundaries', async () => {
  const counters = new Uint8Array(8192).fill(15)
  const packet = Buffer.alloc(188)
  packet.set([0x47, 1, 0, 0x10])
  const data = Buffer.concat([packet,packet])
  for (const start of [0,2]) {
    const result = []
    const stream = Readable.from([data.subarray(0,120), data.subarray(120)]).pipe(continuousPackets(counters))
    for await (const part of stream) result.push(part)
    const out = Buffer.concat(result)
    assert.equal(out.length,376)
    assert.equal(out[3], 16 + start)
    assert.equal(out[191], 17 + start)
  }
})

test('discovery handles split replies and filters audio-only receivers', () => {
  const name = 'Screen._googlecast._tcp.local'
  const replies = [
    { type:'SRV', name, data:{target:'screen.local',port:8009} },
    { type:'TXT', name, data:['ca=1','fn=Living\tRoom'] },
    { type:'SRV', name:'Speaker._googlecast._tcp.local', data:{target:'screen.local',port:8009} },
    { type:'TXT', name:'Speaker._googlecast._tcp.local', data:['ca=4'] }
  ]
  assert.equal(discover({answers:replies,additionals:[]}), '')
  const host = {type:'A', name:'screen.local', data:'192.0.2.1'}
  assert.equal(discover({answers:[],additionals:[host]}), '192.0.2.1\t8009\tLiving Room')
})
