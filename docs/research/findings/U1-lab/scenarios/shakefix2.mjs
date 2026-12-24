const B = 'http://127.0.0.1:8090/sakuga.html?pattern=fail&dark=1&level=bold'
export default {
  variants: [['fail-bold-today', B], ['fail-bold-literal', `${B}&shakefix=literal`], ['fail-bold-literal+layer', `${B}&shakefix=literal+layer`]],
  opts: { warmMs: 2000 },
}
