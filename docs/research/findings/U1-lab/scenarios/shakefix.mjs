const B = 'http://127.0.0.1:8090/sakuga.html?pattern=fail&dark=1&level=bold'
export default {
  variants: [['fail-bold-today', B], ['fail-bold-prop', `${B}&shakefix=prop`], ['fail-bold-layer', `${B}&shakefix=layer`], ['fail-bold-prop+layer', `${B}&shakefix=prop+layer`], ['fail-bold-noshake', `${B}&shake=off`]],
  opts: { warmMs: 2000 },
}
