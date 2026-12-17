const B = 'http://127.0.0.1:8090/funmode.html'
const hover = async (page) => {
  // Move the pointer across the top-bar buttons: one button entered every 300 ms.
  const boxes = await page.$$eval('.top .btn', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }))
  for (let i = 0; i < 13; i++) { const [x, y] = boxes[i % boxes.length]; await page.mouse.move(x, y); await new Promise((r) => setTimeout(r, 300)) }
}
export default {
  variants: [['dark-idle', `${B}?fun=0`], ['rgb-idle', B], ['rgb-hover', B, { during: hover }], ['dark-hover', `${B}?fun=0`, { during: hover }], ['rgb-crazy-mode', `${B}?crazy=1`]],
  opts: { warmMs: 1500 },
}
