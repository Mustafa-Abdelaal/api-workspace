const B = 'http://127.0.0.1:8090/duelist.html?mode='
export default { variants: [['nofield', B + 'nofield'], ['nofield-batched', B + 'nofield&batch=1'], ['today-batched', B + 'today&batch=1']], opts: { warmMs: 2000 } }
