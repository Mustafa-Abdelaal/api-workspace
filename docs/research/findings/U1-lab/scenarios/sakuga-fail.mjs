const B = 'http://127.0.0.1:8090/sakuga.html?pattern=fail&dark=1'
export default {
  variants: [['fail-bold', `${B}&level=bold`], ['fail-bold-noshake', `${B}&level=bold&shake=off`], ['fail-anime', `${B}&level=anime`], ['fail-anime-noshake', `${B}&level=anime&shake=off`]],
  opts: { warmMs: 2000 },
}
