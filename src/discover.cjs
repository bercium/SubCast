// Discover the Cast receivers advertised during one scan.
const fs = require('node:fs')
const path = require('node:path')
const net = require('node:net')
const file = path.join(__dirname, '../runtime/portable/subcast-tvs.tsv')
const service = '_googlecast._tcp.local'
const devices = new Map()
const hosts = new Map()

function update(packet) {
  for (const rr of [...packet.answers, ...packet.additionals]) {
    const key = rr.name.toLowerCase()
    if (rr.type === 'A' && net.isIPv4(rr.data)) hosts.set(key, rr.data)
    if (!key.endsWith('.' + service) || !['SRV', 'TXT'].includes(rr.type)) continue
    const tv = devices.get(key) || { name: rr.name.slice(0, -service.length - 1) }
    if (rr.type === 'SRV') {
      tv.host = rr.data.target.toLowerCase()
      tv.port = rr.data.port
    } else {
      for (const value of rr.data) {
        const s = value.toString()
        if (s.startsWith('fn=')) tv.name = s.slice(3)
        if (s.startsWith('ca=')) tv.video = !!(Number(s.slice(3)) & 1)
      }
    }
    devices.set(key, tv)
  }
  const lines = []
  for (const tv of devices.values()) {
    const address = hosts.get(tv.host)
    if (address && tv.port && tv.video !== false) {
      const label = tv.name.replace(/[\x00-\x1f<>]/g, ' ').trim()
      lines.push([address, tv.port, label || address].join('\t'))
    }
  }
  return lines.sort().join('\n')
}

if (require.main === module) {
  const interactive = process.argv[2] === '--list'
  if (!interactive) fs.writeFileSync(file, '')
  const mdns = require('multicast-dns')()
  let list = ''
  mdns.on('error', () => process.exit(1))
  mdns.on('response', packet => {
    list = update(packet)
    if (list && !interactive) fs.writeFileSync(file, list + '\n')
  })
  const query = () => mdns.query(service, 'PTR')
  mdns.on('ready', query)
  setTimeout(query, interactive ? 550 : 2000)
  if (!interactive) setTimeout(query, 5000)
  setTimeout(() => {
    mdns.destroy()
    if (interactive) process.stdout.write(list)
  }, interactive ? 1400 : 8500)
}
module.exports = update
