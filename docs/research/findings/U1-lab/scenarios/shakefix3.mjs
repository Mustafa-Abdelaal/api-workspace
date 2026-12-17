const B = 'http://127.0.0.1:8090/sakuga.html?pattern=fail&dark=1'
export default {
  variants: [['fail-bold-today', `${B}&level=bold`], ['fail-bold-waapi', `${B}&level=bold&engine=waapi`], ['fail-anime-today', `${B}&level=anime`], ['fail-anime-waapi', `${B}&level=anime&engine=waapi`]],
  opts: { warmMs: 2000 },
}
