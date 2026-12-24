const B = 'http://127.0.0.1:8090/shake.html'
export default { variants: [['full-plain-div', `${B}?what=full`], ['small-div', `${B}?what=small`]], opts: { warmMs: 1500 } }
