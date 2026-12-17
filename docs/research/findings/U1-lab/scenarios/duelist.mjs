const B = 'http://127.0.0.1:8090/duelist.html?mode='
export default {
  variants: [['today', B + 'today'], ['still', B + 'still'], ['nofield', B + 'nofield'], ['opaque', B + 'opaque'], ['nofield-batched', B + 'nofield&batch=1']],
  opts: { warmMs: 2000 },
}
