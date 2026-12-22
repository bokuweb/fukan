import type { layers } from "./map-layout";

type Layout = ReturnType<typeof layers>;

export function compactMap(
  nodes: Layout["nodes"],
  edges: readonly { from: number; to: number }[],
  vertical: boolean,
  violations: ReadonlySet<number>,
  lost: () => void,
) {
  const canvas = document.createElement("canvas");
  canvas.className = "map-compact";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { depth: false, antialias: false });
  if (!gl) return;
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (!program || !buffer) return;
  const attach = (kind: number, source: string) => {
    const shader = gl.createShader(kind);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  };
  attach(
    gl.VERTEX_SHADER,
    `#version 300 es
    layout(location=0) in vec2 position;
    layout(location=1) in vec2 corner;
    uniform vec4 camera;
    uniform vec2 extent;
    uniform vec2 size;
    void main(){
      vec2 pixel = position * camera.xy + camera.zw + size * corner;
      gl_Position = vec4(pixel / extent * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
    }`,
  );
  attach(
    gl.FRAGMENT_SHADER,
    `#version 300 es
    precision mediump float;
    uniform vec4 ink;
    out vec4 color;
    void main(){ color = ink; }`,
  );
  gl.linkProgram(program);
  const dispose = () => {
    canvas.removeEventListener("webglcontextlost", lost);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
    if (!gl.isContextLost())
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    canvas.remove();
  };
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose();
    return;
  }

  const vertices = new Float32Array(
    8 +
      2 * (nodes.length + violations.size) +
      4 * edges.reduce((n, e) => n + (e.from === e.to ? 4 : 1), 0),
  );
  vertices.set([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
  let cursor = 8;
  function add(p: { x: number; y: number }) {
    vertices[cursor++] = p.x;
    vertices[cursor++] = p.y;
  }
  for (const { from, to } of edges) {
    const node = nodes[from];
    if (from !== to) {
      add(node);
      add(nodes[to]);
      continue;
    }
    const dx = vertical ? 0 : 36,
      dy = vertical ? 19 : 0;
    const x = node.x + (vertical ? node.width / 2 + 44 : 0);
    const y = node.y + (vertical ? 0 : node.height / 2 + 44);
    const a = { x: node.x - dx, y: node.y - dy },
      b = { x: x - dx, y: y - dy };
    const c = { x: x + dx, y: y + dy },
      d = { x: node.x + dx, y: node.y + dy };
    for (const point of [a, b, b, c, c, d, d, a]) add(point);
  }
  const offset = cursor;
  for (const n of nodes) add(n);
  for (const id of violations) add(nodes[id]);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  if (gl.getError() !== gl.NO_ERROR) {
    dispose();
    return;
  }
  gl.enableVertexAttribArray(0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const camera = uniform("camera"),
    size = uniform("size"),
    extent = uniform("extent"),
    ink = uniform("ink");
  canvas.addEventListener("webglcontextlost", lost, { once: true });
  return {
    canvas,
    dispose,
    draw(
      width: number,
      height: number,
      sx: number,
      sy: number,
      x: number,
      y: number,
    ) {
      const ratio = Math.min(2, devicePixelRatio);
      const w = Math.round(width * ratio),
        h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(camera, sx, sy, x, y);
      gl.uniform2f(extent, width, height);
      const dark = document.documentElement.dataset.theme === "dark";
      gl.disableVertexAttribArray(1);
      gl.vertexAttribDivisor(0, 0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(size, 0, 0);
      gl.uniform4fv(ink, dark ? [0.27, 0.34, 0.47, 1] : [0.78, 0.83, 0.92, 1]);
      gl.drawArrays(gl.LINES, 4, offset / 2 - 4);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(0, 1);
      const dx = Math.max(2, nodes[0].width * sx),
        dy = Math.max(2, nodes[0].height * sy);
      gl.uniform2f(size, dx, dy);
      gl.uniform4fv(ink, dark ? [0.52, 0.66, 0.96, 1] : [0.29, 0.43, 0.82, 1]);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, offset * 4);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nodes.length);
      if (violations.size) {
        gl.uniform2f(size, Math.max(7, dx), Math.max(7, dy));
        gl.uniform4f(ink, 1, 0.26, 0.34, 1);
        gl.vertexAttribPointer(
          0,
          2,
          gl.FLOAT,
          false,
          0,
          (offset + nodes.length * 2) * 4,
        );
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, violations.size);
      }
    },
  };
}
