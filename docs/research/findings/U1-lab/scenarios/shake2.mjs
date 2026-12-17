const B = 'http://127.0.0.1:8090/shake.html'
export default { variants: [['workspace-no-container', `${B}?nocq=1`], ['workspace-20rows', `${B}?rows=20`], ['workspace-0rows-nocq', `${B}?rows=0&nocq=1`]], opts: { warmMs: 1500 } }
