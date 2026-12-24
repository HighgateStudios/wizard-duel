// What draws the picture. A browser with graphics acceleration switched off still runs the game, but on the processor, at a few frames a second.

export interface Graphics { raw: string; name: string; software: boolean }

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x2484) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "NVIDIA GeForce RTX 3070" */
export function describe(raw: string): Graphics {
  const name = (/^ANGLE \([^,]*, (.*), [^,]*\)$/.exec(raw)?.[1] ?? raw)
    .replace(/^ANGLE Metal Renderer: |^Mesa |\s*\(0x[0-9a-f]+\)|\s+Direct3D.*$|\/PCIe.*$|, or similar$/gi, '').trim();
  return { raw, name: name || 'unknown', software: /swiftshader|basic render|llvmpipe|softpipe|software/i.test(raw) };
}

export function graphics(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const x = gl.getExtension('WEBGL_debug_renderer_info');
  return describe(String((x && gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || ''));
}

const TURN_ON = 'In your browser’s settings, search for “acceleration”, turn on graphics acceleration, and restart the browser. If it is on already, update your graphics driver.';
export const ADVICE = {
  none: `This browser cannot draw 3D graphics right now. ${TURN_ON}`,
  software: { title: 'This browser is not using your graphics card', text: `The game will be very slow. ${TURN_ON}` },
  slow: (name: string) => ({
    title: 'The game runs slowly on this computer',
    text: `It is drawn by: ${name}. If this computer has a faster graphics card, ${/Windows/.test(navigator.userAgent) ? 'open Windows Settings > System > Display > Graphics, add this browser, and choose High performance' : 'set this browser to use that one'}. Closing other programs and tabs can help too.`,
  }),
};
