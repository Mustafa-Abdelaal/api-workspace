const B = 'http://127.0.0.1:8090/duelist.html?mode=today&switch='
export default { variants: [['switch-none', B + 'none'], ['switch-vt-fade', B + 'fade'], ['switch-vt-circle', B + 'circle']], opts: { warmMs: 2000 } }
