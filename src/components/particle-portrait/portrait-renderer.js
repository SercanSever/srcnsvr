const SIZE = 80; // portrait size, css px
const STAGE = 220; // canvas size, leaves room for scattered particles
const GRID = SIZE; // one particle per css px keeps the grid free of moire
const RADIUS = 26; // pointer influence, css px
const REACH = SIZE / 2 + 20; // the portrait ignores the pointer beyond this
const STEP = 1000 / 60;

const VERTEX = `
attribute vec3 position;
attribute vec3 color;
uniform vec2 tilt;
uniform float pointSize;
varying vec3 vColor;
void main() {
  float cy = cos(tilt.x), sy = sin(tilt.x);
  float cx = cos(tilt.y), sx = sin(tilt.y);
  vec3 p = position;
  p = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  p = vec3(p.x, p.y * cx - p.z * sx, p.z * cx + p.y * sx);
  float scale = 260.0 / (260.0 - p.z);
  gl_Position = vec4(p.xy * scale / ${(STAGE / 2).toFixed(1)} * vec2(1.0, -1.0), 0.0, 1.0);
  gl_PointSize = pointSize * scale;
  vColor = color;
}`;

const FRAGMENT = `
precision mediump float;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = 1.0 - smoothstep(0.38, 0.5, d);
  gl_FragColor = vec4(vColor * a, a);
}`;

const createProgram = (gl) => {
  const program = gl.createProgram();
  [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ].forEach(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  });
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
};

// Turns the photo into particles: colour from the pixel, depth from a dome
// (head shape) plus brightness (facial relief).
const sampleImage = (image) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GRID;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    GRID,
    GRID
  );
  const { data } = ctx.getImageData(0, 0, GRID, GRID);
  const home = [];
  const color = [];

  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const i = (row * GRID + col) * 4;
      const x = (col + 0.5) / GRID - 0.5;
      const y = (row + 0.5) / GRID - 0.5;
      const r = Math.hypot(x, y) * 2;
      if (r > 1 || data[i + 3] < 200) continue;

      const rgb = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      const light = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
      home.push(x * SIZE, y * SIZE, Math.sqrt(1 - r * r) * 16 + light * 10 - 12);
      color.push(...rgb);
    }
  }
  return { home: new Float32Array(home), color: new Float32Array(color) };
};

export const createPortrait = (wrapper, src) => {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false });
  const program = gl && createProgram(gl);
  if (!program) return null;

  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = canvas.height = Math.round(STAGE * dpr);
  canvas.style.width = canvas.style.height = `${STAGE}px`;
  canvas.setAttribute("aria-hidden", "true");

  const pointer = { x: 0, y: 0, active: false };
  const tilt = { x: 0, y: 0, targetX: 0, targetY: 0 };
  let home, position, velocity, uniforms;
  let frame = 0;
  let last = 0;
  let pending = 0;
  let destroyed = false;

  const simulate = () => {
    let moving = false;
    for (let i = 0; i < home.length; i += 3) {
      const dx = position[i] - pointer.x;
      const dy = position[i + 1] - pointer.y;
      const distance = Math.hypot(dx, dy) || 0.01;

      if (pointer.active && distance < RADIUS) {
        const force = (1 - distance / RADIUS) ** 2 * 2.6;
        velocity[i] += (dx / distance) * force;
        velocity[i + 1] += (dy / distance) * force;
        velocity[i + 2] += force * (i % 2 ? 1 : -1);
      }

      // Slightly different springs keep the particles from moving in lockstep.
      const spring = 0.02 + (i % 7) * 0.003;
      for (let axis = i; axis < i + 3; axis++) {
        const offset = home[axis] - position[axis];
        velocity[axis] = (velocity[axis] + offset * spring) * 0.86;
        position[axis] += velocity[axis];
        if (Math.abs(offset) > 0.02 || Math.abs(velocity[axis]) > 0.02) {
          moving = true;
        }
      }
    }

    tilt.x += (tilt.targetX - tilt.x) * 0.08;
    tilt.y += (tilt.targetY - tilt.y) * 0.08;
    return (
      moving ||
      Math.abs(tilt.targetX - tilt.x) > 0.001 ||
      Math.abs(tilt.targetY - tilt.y) > 0.001
    );
  };

  const draw = () => {
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, position);
    gl.uniform2f(uniforms.tilt, tilt.x, tilt.y);
    gl.drawArrays(gl.POINTS, 0, home.length / 3);
  };

  // Runs only while something moves, so an idle page costs nothing.
  const render = (now) => {
    pending = Math.min(pending + now - last, STEP * 4);
    last = now;
    let moving = true;
    while (pending >= STEP) {
      moving = simulate();
      pending -= STEP;
    }
    draw();
    frame = moving ? requestAnimationFrame(render) : 0;
  };

  const wake = () => {
    if (frame || !home || destroyed) return;
    last = performance.now();
    pending = 0;
    frame = requestAnimationFrame(render);
  };

  const release = () => {
    pointer.active = false;
    tilt.targetX = tilt.targetY = 0;
    wake();
  };

  const handlePointer = (event) => {
    const rect = wrapper.getBoundingClientRect();
    pointer.x = event.clientX - rect.left - rect.width / 2;
    pointer.y = event.clientY - rect.top - rect.height / 2;
    if (Math.hypot(pointer.x, pointer.y) > REACH) {
      if (pointer.active) release();
      return;
    }
    pointer.active = true;
    tilt.targetX = (pointer.x / REACH) * 0.3;
    tilt.targetY = (pointer.y / REACH) * -0.25;
    wake();
  };

  // A tap is too short for the hover force, so it scatters everything at once.
  const handlePointerDown = (event) => {
    handlePointer(event);
    if (!pointer.active) return;
    for (let i = 0; i < home.length; i += 3) {
      const dx = position[i] - pointer.x;
      const dy = position[i + 1] - pointer.y;
      const distance = Math.hypot(dx, dy) || 0.01;
      const force = 3 + Math.random() * 7;
      velocity[i] += (dx / distance) * force;
      velocity[i + 1] += (dy / distance) * force;
      velocity[i + 2] += (Math.random() - 0.5) * 14;
    }
  };

  const handlePointerEnd = (event) => {
    if (event.pointerType !== "mouse") release();
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    destroyed = true;
    window.removeEventListener("pointermove", handlePointer);
    window.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointerup", handlePointerEnd);
    window.removeEventListener("pointercancel", handlePointerEnd);
    document.documentElement.removeEventListener("pointerleave", release);
    canvas.removeEventListener("webglcontextlost", stop);
    canvas.remove();
    wrapper.classList.remove("ready");
  };

  const start = (image) => {
    if (destroyed) return;
    const sample = sampleImage(image);
    const count = sample.home.length;
    const start = new Float32Array(count);
    for (let i = 0; i < count; i += 3) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 35 + Math.random() * 65;
      start[i] = Math.cos(angle) * radius;
      start[i + 1] = Math.sin(angle) * radius;
      start[i + 2] = (Math.random() - 0.5) * 120;
    }
    home = sample.home;
    position = start;
    velocity = new Float32Array(count);

    gl.useProgram(program);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const attribute = (name, data, usage) => {
      const location = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
    };
    attribute("color", sample.color, gl.STATIC_DRAW);
    attribute("position", position, gl.DYNAMIC_DRAW); // stays bound for draw()
    uniforms = { tilt: gl.getUniformLocation(program, "tilt") };
    gl.uniform1f(
      gl.getUniformLocation(program, "pointSize"),
      (SIZE / GRID) * 1.75 * dpr
    );

    wrapper.appendChild(canvas);
    wrapper.classList.add("ready");
    window.addEventListener("pointermove", handlePointer, { passive: true });
    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
    document.documentElement.addEventListener("pointerleave", release);
    canvas.addEventListener("webglcontextlost", stop);
    wake();
  };

  const image = new Image();
  image.src = src;
  image.decode().then(
    () => start(image),
    () => {}
  );

  return stop;
};
