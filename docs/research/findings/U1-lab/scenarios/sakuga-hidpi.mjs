const B = 'http://127.0.0.1:8090/sakuga.html?pattern=send&dark=1&level=anime'
export default {
  variants: [['dsf2-before', `${B}&engine=before`], ['dsf2-after', `${B}&engine=after`], ['dsf2-after-scale1', `${B}&engine=scale1`]],
  opts: { warmMs: 2000, viewport: { width: 1440, height: 900, deviceScaleFactor: 2 } },
}
