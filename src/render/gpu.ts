// What draws the picture. A browser with graphics acceleration switched off still runs the game, but on the processor, at a few frames a second.

export interface Graphics {
  raw: string;
  /** For people. */
  name: string;
  /** Firefox never tells which card it is, against tracking. It names an old one of the same maker: every newer NVIDIA is a "GeForce GTX 980". */
  standIn: string;
  software: boolean;
}

/** "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x2484) Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "NVIDIA GeForce RTX 3070" */
export function describe(raw: string): Graphics {
  const hidden = /, or similar$|^Generic Renderer$/.test(raw), whole = raw.replace(/, or similar$/, '');
  const card = (/^ANGLE \((?:[^,]*, )?(.*?)(?:, [^,]*)?\)(?: on Vulkan.*)?$/.exec(whole)?.[1] ?? whole)
    .replace(/^ANGLE Metal Renderer: |^Mesa |\s*\(0x[0-9a-f]+\)|\s+Direct3D.*$|\/PCIe.*$/gi, '').trim() || 'unknown';
  const maker = /nvidia|geforce/i.test(card) ? 'NVIDIA' : /amd|radeon/i.test(card) ? 'AMD' : /intel/i.test(card) ? 'Intel' : /apple/i.test(card) ? 'Apple' : 'unknown';
  return { raw, name: hidden ? `${maker} graphics, exact model hidden by Firefox` : card, standIn: hidden ? card : '', software: /swiftshader|basic render|llvmpipe|softpipe|software/i.test(raw) };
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
