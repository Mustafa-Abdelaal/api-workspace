// Userspace delay proxy: adds DELAY ms one way to every chunk in both directions (RTT = 2*DELAY).
'use strict'
const net = require('net')
const [, , listen, target, delay] = process.argv
const [th, tp] = target.split(':')
net.createServer(c => {
  c.pause()
  const u = net.connect(+tp, th, () => c.resume())
  const pipe = (a, b) => { a.on('data', d => setTimeout(() => b.write(d), +delay)); a.on('end', () => setTimeout(() => b.end(), +delay)); a.on('error', () => b.destroy()) }
  pipe(c, u); pipe(u, c)
}).listen(+listen, '127.0.0.1', () => console.log('proxy', listen, '->', target, delay, 'ms one way'))
