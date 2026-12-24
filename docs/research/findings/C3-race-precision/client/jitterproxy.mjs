// Path-jitter emulator (netem is not available in this kernel). Raw TCP relay, TLS passes
// through untouched. Client->server bytes of each connection are delayed by BASE ms plus a
// random 0..JITTER ms drawn per chunk, order kept within a connection. Responses are not
// delayed. One HTTP/2 connection therefore gets one delay for a whole release packet, while
// N HTTP/1.1 connections each get their own: the effect the single-packet attack removes.
// usage: node jitterproxy.mjs LISTEN_HOST LISTEN_PORT TARGET_PORT BASE_MS JITTER_MS
import net from 'node:net'
const [host, lport, tport, base, jit] = process.argv.slice(2)
net.createServer(c => {
  c.setNoDelay(true)
  const up = net.connect(+tport, host); up.setNoDelay(true)
  // One queue and one timer per connection: separate timers due in the same millisecond can
  // fire out of order in Node and would scramble the TLS byte stream.
  let last = 0; const queue = []; let timer = null
  const pump = () => {
    timer = null
    while (queue.length && queue[0].due <= performance.now()) up.write(queue.shift().d)
    if (queue.length) timer = setTimeout(pump, Math.max(0, queue[0].due - performance.now()))
  }
  c.on('data', d => {
    const due = Math.max(last, performance.now() + +base + Math.random() * +jit); last = due
    queue.push({ due, d }); if (!timer) timer = setTimeout(pump, Math.max(0, due - performance.now()))
  })
  up.on('data', d => c.write(d))
  const end = () => { c.destroy(); up.destroy() }
  c.on('close', end); up.on('close', end); c.on('error', end); up.on('error', end)
}).listen(+lport, host, 4096, () => console.log('jitter proxy', lport, '->', tport, base, jit))
