// Is this browser drawing without a GPU? Reads the WebGL renderer string once (no canvas left
// behind) and names the software rasterisers we know. Returns { renderer, software, source }.
// Firefox reports a sanitised renderer through RENDERER itself; Chromium needs the debug extension;
// Brave may randomise or hide both, so "unknown" must be treated as "not known to be slow".
export function detectRenderer() {
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    if (!gl) return { renderer: null, software: 'unknown', source: 'no-webgl' }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    const software = /swiftshader|llvmpipe|softpipe|software|basic render driver|mesa offscreen/i.test(renderer)
    return { renderer, software, source: ext ? 'debug-ext' : 'renderer' }
  } catch {
    return { renderer: null, software: 'unknown', source: 'error' }
  }
}
