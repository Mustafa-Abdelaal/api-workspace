const B = 'http://127.0.0.1:8090/sakuga.html'
const v = []
for (const level of ['subtle', 'bold', 'crazy', 'anime']) for (const engine of ['before', 'after']) v.push([`send-${level}-${engine}`, `${B}?pattern=send&dark=1&level=${level}&engine=${engine}`])
for (const engine of ['before', 'after']) v.push([`type-anime-${engine}`, `${B}?pattern=type&dark=1&level=anime&engine=${engine}`])
v.push(['send-anime-noshake', `${B}?pattern=send&dark=1&level=anime&engine=before&shake=off`])
v.push(['send-off', 'http://127.0.0.1:8090/idle.html'])
export default { variants: v, opts: { warmMs: 2000 } }
