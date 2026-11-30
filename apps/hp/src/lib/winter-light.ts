// «Winter Light», dark (Sergei 2026-11-30: «сделай как здесь … Winter Light, только цветовая гамма темная»).
// Ported from Sergei's ORAMA lab sketch (myprojecct/orama-site/src/sketches/halkidiki/winter-light.glsl + common.glsl):
// a patch of light from a shuttered window crosses a wall very slowly, as over a whole day; the slats stripe it and its
// edges soften the further it falls; the pointer nudges the sun. Here the wall is dark ink and the light a warm, low glow,
// so the white words stay readable. One WebGL canvas, no files; without WebGL the dark ground stays (CSS).
// The same canvas is the list's top on desktop, and the time goes on from the home page (home → list is one move).
const COMMON = `precision highp float;
uniform vec2 R, M; uniform float T;
float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * n(p); p = mat2(.8, .6, -.6, .8) * p * 2.02 + 3.1; a *= .5; } return v; }
vec2 UV() { return (2. * gl_FragCoord.xy - R) / R.y; }
float grain() { return (h(gl_FragCoord.xy + fract(T * 7.)) - .5) * .018; }
`;
const WINTER = `const float DAY = 120.;
float windowLight(vec2 p, float ph) {
  vec2 c = vec2(mix(-2.7, 2.7, ph), .05 + .08 * sin(ph * 3.14159));
  float shear = mix(.85, -.85, ph) + M.x * .06;
  vec2 q = p - c; q.x -= shear * q.y;
  vec2 size = vec2(.95 + .25 * sin(ph * 3.14159), .66);   // wider leaves, longer slats (Sergei 2026-11-30 «сделай их длинее в ширину»)
  float soft = .045 + .08 * abs(shear) + .03 * (q.y + size.y);
  q += (vec2(fbm(p * 2.5 + 3.), fbm(p * 2.5 + 9.)) - .5) * .03;
  float frame = smoothstep(size.x + soft, size.x - soft, abs(q.x)) * smoothstep(size.y + soft, size.y - soft, abs(q.y));
  float mullion = smoothstep(.0, .02 + soft * 1.2, abs(q.x));
  float d = abs(fract(q.y * 9. + .5 * M.y) - .5);
  float w = .07 + soft * 2.5;
  float slats = smoothstep(.36 + w, .36 - w, d);
  return frame * mullion * mix(1., slats, .75);
}
void main() {
  vec2 p = UV();
  float ph = fract(T / DAY + .35);
  float plaster = .03 * (fbm(p * 3.) - .5) + .015 * (fbm(p * 22.) - .5);
  vec3 shade = vec3(.055, .058, .062) + plaster * .35;                 // the dark wall: ink, a breath of plaster
  shade *= 1.0 - .25 * smoothstep(-1., 1., p.y);                        // darker toward the ceiling
  vec3 sun = vec3(.30, .265, .215) + plaster * .25;                     // low winter sun, warm and dim on the dark wall
  float fade = smoothstep(0., .12, ph) * smoothstep(1., .88, ph);
  float light = windowLight(p, ph) * fade;
  vec3 col = mix(shade, sun, light);
  col += vec3(.02, .012, 0.) * light * smoothstep(.9, 1., 1. - abs(ph - .5) * 2.);
  col += grain() * .6;
  gl_FragColor = vec4(col, 1.);
}`;

/** Runs the dark Winter Light on `canvas`; `t0` = the time to start from (seconds). Returns a getter of the current time. */
export function mountWinterLight(canvas: HTMLCanvasElement, t0 = 20): (() => number) | null {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, COMMON + WINTER));
  gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const u = { R: gl.getUniformLocation(pr, 'R'), M: gl.getUniformLocation(pr, 'M'), T: gl.getUniformLocation(pr, 'T') };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const m = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); m.tx = (e.clientX - r.left) / r.width * 2 - 1; m.ty = 1 - (e.clientY - r.top) / r.height * 2; }, { passive: true });
  let t = t0, last = 0;
  const draw = () => {
    const k = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.useProgram(pr);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.R, w, h); gl.uniform2f(u.M, m.x, m.y); gl.uniform1f(u.T, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    t += Math.min((now - last) / 1000 || 0, .05); last = now;
    m.x += (m.tx - m.x) * .03; m.y += (m.ty - m.y) * .03;
    draw();
  };
  if (still) { draw(); addEventListener('resize', draw); } else requestAnimationFrame(frame);
  return () => t;
}
