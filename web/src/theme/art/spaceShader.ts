/**
 * The moving space backdrop: the painted space art (art/space.webp) seen from a slowly drifting
 * ship. A WebGL fragment shader breathes the view in and out, swirls space-time gently around the
 * gravity well, ripples the grid, streams faint stars outward from the well (forward motion), and
 * now and then lets a melted clock (cut from the art itself) drift past, growing and turning as it
 * passes. `startSpaceShader` returns a stop function, or null without WebGL (show the still image).
 */

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

const FRAGMENT = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform float u_time;
uniform float u_aspect;   // image width / height

// the gravity well in the art, and one melted clock to cut out (image uv, y down)
const vec2 WELL = vec2(0.295, 0.52);
const vec4 CLOCK = vec4(0.758, 0.105, 0.918, 0.338);

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  uv.y = 1.0 - uv.y;
  float aspect = u_res.x / u_res.y;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);          // screen, height 1, centred
  float k = min(1.0, u_aspect / aspect);              // cover the screen with the art
  float t = u_time;

  // a slow breathing zoom towards the well, with a gentle drift
  float zoom = 1.12 + 0.07 * sin(t * 0.045);
  vec2 drift = 0.025 * vec2(sin(t * 0.031), cos(t * 0.023));
  vec2 img = vec2(0.5) + drift + vec2(p.x / u_aspect, p.y) * k;
  img = WELL + (img - WELL) / zoom;

  // lensing: space-time swirls a little around the well
  vec2 d = (img - WELL) * vec2(u_aspect, 1.0);
  float r = length(d);
  float swirl = 0.35 * exp(-r / 0.16) * sin(t * 0.08) + 0.06 * exp(-r / 0.4) * sin(t * 0.05 + 1.0);
  d = rot(swirl) * d;
  img = WELL + d / vec2(u_aspect, 1.0);
  // a faint ripple through the grid
  img += 0.0025 * vec2(sin(img.y * 18.0 + t * 0.35), cos(img.x * 14.0 - t * 0.3));

  vec3 col = texture2D(u_tex, clamp(img, 0.001, 0.999)).rgb;

  // where the well is on screen
  vec2 wellImg = WELL;
  vec2 wellScreen = (((wellImg - WELL) * zoom + WELL) - vec2(0.5) - drift) / k * vec2(u_aspect, 1.0);
  vec2 q = p - wellScreen;
  float qr = length(q);
  float qa = atan(q.y, q.x);

  // stars streaming outward from the well: three layers, each faster (closer) than the last
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float speed = 0.03 + 0.03 * fi;
    float lr = log(qr + 0.02) - t * speed;           // outward motion in log-radius
    vec2 cell = vec2(floor(qa * (14.0 + fi * 8.0) / 6.2832), floor(lr * (5.0 + fi * 2.0)));
    float h = hash(cell + fi * 17.0);
    if (h > 0.86) {
      vec2 f = vec2(fract(qa * (14.0 + fi * 8.0) / 6.2832), fract(lr * (5.0 + fi * 2.0)));
      float star = smoothstep(0.12, 0.0, length((f - 0.5) * vec2(1.0, 0.45 + 0.4 * fi)));
      float twinkle = 0.6 + 0.4 * sin(t * (1.5 + h * 3.0) + h * 40.0);
      col += vec3(0.75, 0.65, 1.0) * star * twinkle * (0.25 + 0.2 * fi) * smoothstep(0.03, 0.25, qr);
    }
  }

  // now and then a melted clock drifts past, growing and turning as it comes closer
  for (int i = 0; i < 2; i++) {
    float period = 31.0 + 9.0 * float(i);
    float run = t / period + float(i) * 0.47;
    float phase = fract(run);
    float seed = hash(vec2(floor(run), float(i) * 7.0));
    if (seed < 0.35) continue;                          // some cycles stay empty
    float ang = seed * 6.2832;
    vec2 dir = vec2(cos(ang), sin(ang));
    vec2 pos = wellScreen + dir * (0.06 + 1.1 * phase * phase) + vec2(0.0, -0.05);
    float size = mix(0.03, 0.42, phase * phase);
    vec2 local = rot(-(phase * 1.4 + seed * 3.0) * (seed > 0.6 ? 1.0 : -1.0)) * (p - pos) / size;
    if (abs(local.x) < 0.5 && abs(local.y) < 0.5) {
      vec2 cuv = mix(CLOCK.xy, CLOCK.zw, local + 0.5);
      vec3 clock = texture2D(u_tex, cuv).rgb;
      float mask = smoothstep(0.5, 0.36, length(local));
      float fade = smoothstep(0.0, 0.18, phase) * smoothstep(1.0, 0.7, phase);
      // a soft lavender rim light so the clock reads as an object passing by
      vec3 lit = clock * 2.5 + vec3(0.08, 0.04, 0.16);
      col = mix(col, max(col, lit), mask * fade * 0.72);
    }
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn("space shader:", gl.getShaderInfoLog(shader));
    return null;
  }
  return shader;
}

export interface SpaceShaderOptions {
  readonly imageUrl: string;
  /** render at this fraction of the CSS size (it is soft art; this keeps it cheap) */
  readonly scale?: number;
  /** draw a single frame and stop (prefers-reduced-motion) */
  readonly still?: boolean;
  /** a fixed moment in seconds instead of the clock (previews and tests); implies `still` */
  readonly time?: number;
  /** the browser took the graphics context away: show the still image */
  readonly onLost?: () => void;
}

export function startSpaceShader(
  canvas: HTMLCanvasElement,
  options: SpaceShaderOptions,
): (() => void) | null {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(program, "u_res");
  const uTime = gl.getUniformLocation(program, "u_time");
  const uAspect = gl.getUniformLocation(program, "u_aspect");
  gl.uniform1i(gl.getUniformLocation(program, "u_tex"), 0);

  const lost = () => options.onLost?.();
  canvas.addEventListener("webglcontextlost", lost);
  let stopped = false;
  let ready = false;
  let frame = 0;
  // start somewhere along the journey, so every screen looks a little different
  const origin = performance.now() / 1000 - 40 - Math.random() * 400;

  const image = new Image();
  image.src = options.imageUrl;
  void image.decode().then(
    () => {
      if (stopped) return;
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      gl.uniform1f(uAspect, image.naturalWidth / image.naturalHeight);
      ready = true;
      draw();
    },
    () => undefined,
  );

  const scale = options.scale ?? 0.6;
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * scale));
    const h = Math.max(1, Math.round(rect.height * scale));
    gl.uniform2f(uRes, w, h);
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    gl.viewport(0, 0, w, h);
    // (a new size wipes the canvas: drawn again before the browser shows it)
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  function draw() {
    if (stopped || !ready) return;
    gl?.uniform1f(uTime, options.time ?? performance.now() / 1000 - origin);
    gl?.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  const loop = () => {
    if (stopped) return;
    draw();
    frame = requestAnimationFrame(loop);
  };
  if (!options.still && options.time === undefined) frame = requestAnimationFrame(loop);

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    canvas.removeEventListener("webglcontextlost", lost);
  };
}
