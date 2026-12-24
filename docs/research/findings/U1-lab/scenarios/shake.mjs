const B = 'http://127.0.0.1:8090/shake.html'
export default { variants: [['small-div', `${B}?what=small`], ['workspace', B], ['workspace-will-change', `${B}?wc=1`], ['workspace-no-scrollers', `${B}?nooverflow=1`]], opts: { warmMs: 1500 } }
