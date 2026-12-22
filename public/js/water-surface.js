/* Cascade's page background: one continuous sheet of water seen from above, drawn by a
   small shader. Light lines wander and fade, slow swells pass under them, and a drop lands
   now and then somewhere new. The pattern comes from noise, never from a tiled picture, so
   no part of it repeats across the screen or over time. It paints see-through light over the
   page's own blue gradient; with no WebGL, the guest simply sees that gradient. */

const WATER_VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

const WATER_FRAG = `
precision highp float;
uniform vec2 uSize;    // css pixels
uniform float uScale;  // buffer pixels per css pixel
uniform float uRef;    // height the view is framed for
uniform float uTime;
uniform vec4 uDrops[4]; // x, y on the water, age in seconds, strength

vec2 hash2(vec2 p){
  vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i).x, hash2(i + vec2(1., 0.)).x, f.x),
             mix(hash2(i + vec2(0., 1.)).x, hash2(i + vec2(1., 1.)).x, f.x), f.y);
}
// Distance to the nearest border between drifting cells: the bright net light makes in water.
float net(vec2 p, float t){
  vec2 i = floor(p), f = fract(p);
  float a = 8., b = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 h = hash2(i + g);
    vec2 r = g + .5 + .42 * sin(t * (.6 + .5 * h.yx) + 6.2831 * h) - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(b) - sqrt(a);
}
void main(){
  vec2 px = gl_FragCoord.xy / uScale;
  float v = (uSize.y - px.y) / uRef;         // 0 at the top of the screen, 1 at the bottom
  float z = 1. / (v + .45);                  // far water up high, near water at the feet
  vec2 w = vec2((px.x - uSize.x * .5) / uRef * z, 1.7 * z);

  float ring = 0.;
  vec2 push = vec2(0.);
  for (int k = 0; k < 4; k++) {
    vec2 d = w - uDrops[k].xy;
    float r = length(d), age = uDrops[k].z;
    float e = r - age * .085;
    float env = exp(-e * e * 1500.) * uDrops[k].w;
    float s = sin(e * 150.);
    ring += env * (.5 + .5 * s);
    push += d / max(r, .001) * env * s * .02;
  }

  float t = uTime;
  vec2 p = (w + push) * 5.2 + vec2(t * .05, t * .09);
  vec2 bend = vec2(noise(p * .8 + vec2(0., t * .16)), noise(p * .8 + vec2(17.3, -t * .14))) - .5;
  p += bend * 1.5;
  float swell = noise(w * vec2(2.1, 1.5) + vec2(-t * .05, t * .11));
  float patchy = smoothstep(.22, .8, noise(w * 2.7 + vec2(31. + t * .04, t * .07)));
  float width = mix(.10, .30, noise(p * .6 + 9.));
  float a = 1. - smoothstep(0., width, net(p, t));
  float b = 1. - smoothstep(0., .34, net(p * 1.63 + vec2(5.2, -t * .07), t * 1.2 + 4.));
  float lines = a * a * (.35 + .65 * patchy) + b * b * .28 * (1. - .5 * patchy);
  float glint = pow(a * b, 3.) * smoothstep(.55, .9, noise(p * 2.3 + t * .7));

  float far = smoothstep(.02, .42, v);       // quiet behind the title
  float light = (lines * .40 + glint * .55) * mix(.22, 1., far) + ring * .42 * mix(.4, 1., far);
  light += smoothstep(.5, .95, swell) * .13;
  float shade = smoothstep(.52, .1, swell) * .20 * mix(.5, 1., far);
  light = clamp(light, 0., .8);
  vec3 col = mix(vec3(.72, .93, 1.), vec3(1.), clamp(light * 1.5, 0., 1.)) * light
           + vec3(.03, .33, .62) * shade * (1. - light);
  gl_FragColor = vec4(col, light + shade * (1. - light));
}`;

function createWaterSurface(canvas, { paused, still } = {}) {
  const FRAME = 1000 / 30;
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return null;
  let at = null;
  let raf = 0;
  let running = false;
  let last = 0;
  let ref = 0;
  let width = 0;
  let height = 0;
  // Start somewhere different on every visit.
  let time = Math.random() * 200;
  const drops = Array.from({ length: 4 }, (_, i) => ({ x: 0, y: 0, age: -0.6 - i * 1.7, life: 4 }));
  const packed = new Float32Array(16);

  function build() {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, WATER_VERT], [gl.FRAGMENT_SHADER, WATER_FRAG]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    at = {};
    for (const name of ['uSize', 'uScale', 'uRef', 'uTime', 'uDrops']) at[name] = gl.getUniformLocation(program, name);
    return true;
  }

  /** True when the buffer changed size, which also clears it. */
  function layout() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w < 2 || h < 2 || (w === width && h === height)) return false;
    // The water is soft, so one buffer pixel per css pixel is plenty; big screens get less.
    const scale = Math.min(1, Math.sqrt(700000 / (w * h)));
    // Only a new width reframes the view: a phone's sliding address bar must not stretch it.
    ref = w === width ? Math.max(ref, h) : h;
    width = w;
    height = h;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.uSize, w, h);
    gl.uniform1f(at.uScale, canvas.width / w);
    gl.uniform1f(at.uRef, ref);
    return true;
  }

  function land(drop) {
    const v = 0.2 + Math.random() * 0.75;
    const z = 1 / (v + 0.45);
    drop.x = (Math.random() - 0.5) * (width / ref) * z;
    drop.y = 1.7 * z;
    drop.life = 3 + Math.random() * 2;
  }

  function step(dt) {
    time += dt;
    for (const drop of drops) {
      const before = drop.age;
      drop.age += dt;
      if (before < 0 && drop.age >= 0) land(drop);
      if (drop.age > drop.life) drop.age = -0.5 - Math.random() * 5;
    }
  }

  function draw() {
    drops.forEach((drop, i) => {
      const on = drop.age > 0 ? Math.min(1, drop.age * 4) * Math.max(0, 1 - drop.age / drop.life) ** 1.5 : 0;
      packed.set([drop.x, drop.y, Math.max(0, drop.age), on], i * 4);
    });
    gl.uniform1f(at.uTime, time);
    gl.uniform4fv(at.uDrops, packed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function frame(now) {
    raf = window.requestAnimationFrame(frame);
    if (!at) return;
    const resized = layout();
    if (!width) return;
    const hold = still || document.hidden || paused?.();
    if (hold) {
      last = 0;
      if (resized) draw();
      return;
    }
    if (last && now - last < FRAME - 4 && !resized) return;
    step(last ? Math.min(0.1, (now - last) / 1000) : 0.016);
    last = now;
    draw();
  }

  const onLost = (event) => { event.preventDefault(); at = null; };
  const onRestored = () => { width = 0; height = 0; build(); };

  if (!build()) return null;
  return {
    start() {
      if (running) return;
      running = true;
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
      raf = window.requestAnimationFrame(frame);
    },
    stop() {
      if (!running) return;
      running = false;
      window.cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      // Phones allow only a few live contexts, so hand this one back when the page closes.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
