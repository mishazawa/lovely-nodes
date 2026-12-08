// The WebGL2 edge: uploads MeshBuffers and draws them with a camera. Shaded faces
// (their corners' normals and colours, light from the eye, back faces tinted), edges
// on top (faces alone in shaded, edges alone and through the mesh in wireframe), open polylines in their colours, loose points as dots, and the ground grid. Every decision about what to draw is in meshBuffers,
// groundGrid and camera; this file only talks to WebGL through twgl.
import * as twgl from "twgl.js";
import { mat4 } from "gl-matrix";
import { cameraEye, depthRow, projectionMatrix, viewMatrix, type Camera } from "./camera.js";
import { groundGrid } from "./groundGrid.js";
import { uvGrid } from "./uvView.js";
import type { HighlightBuffers, MeshBuffers } from "./meshBuffers.js";
import type { Shading } from "./displayOptions.js";
import type { DepthMap } from "./hiddenLabels.js";

const SHADED_VS = `#version 300 es
in vec3 position;
in vec3 normal;
in vec3 color;
in vec2 uv;
uniform mat4 viewProjection;
out vec3 vNormal;
out vec3 vPosition;
out vec3 vColor;
out vec2 vUv;
void main() {
  vNormal = normal;
  vPosition = position;
  vColor = color;
  vUv = uv;
  gl_Position = viewProjection * vec4(position, 1.0);
}`;

const SHADED_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPosition;
in vec3 vColor;
in vec2 vUv;
uniform vec3 eye;
uniform vec3 backTint;
uniform float checker;
out vec4 color;
void main() {
  vec3 toEye = normalize(eye - vPosition);
  // The winding seen on screen decides the side (counter-clockwise is the front);
  // the (maybe smooth) normal, else the triangle's own, the light.
  vec3 faceNormal = normalize(cross(dFdx(vPosition), dFdy(vPosition)));
  vec3 n = length(vNormal) > 0.0 ? normalize(vNormal) : faceNormal;
  bool front = gl_FrontFacing;
  vec3 base = front ? vColor : vColor * backTint;
  // The uv checker (ADR 0025): eight tiles across 0..1, dark and light.
  if (checker > 0.5) {
    vec2 tile = floor(vUv * 8.0);
    base *= mod(tile.x + tile.y, 2.0) < 0.5 ? 0.45 : 1.0;
  }
  // A headlight: lit by how squarely the surface looks at the eye, either side.
  float light = 0.25 + 0.75 * abs(dot(n, toEye));
  color = vec4(base * light, 1.0);
}`;

const FLAT_VS = `#version 300 es
in vec3 position;
uniform mat4 viewProjection;
uniform float pointSize;
void main() {
  gl_Position = viewProjection * vec4(position, 1.0);
  gl_PointSize = pointSize;
}`;

const COLORED_VS = `#version 300 es
in vec3 position;
in vec3 color;
uniform mat4 viewProjection;
out vec3 vColor;
void main() {
  vColor = color;
  gl_Position = viewProjection * vec4(position, 1.0);
}`;

const COLORED_FS = `#version 300 es
precision highp float;
in vec3 vColor;
out vec4 color;
void main() {
  color = vec4(vColor, 1.0);
}`;

const FLAT_FS = `#version 300 es
precision highp float;
uniform vec4 flatColor;
out vec4 color;
void main() {
  color = flatColor;
}`;

// The depth pass for hidden numbers (ADR 0018): each fragment's depth in front of the
// eye (\`depthRow\`, right in both projections) over \`far\`, packed into the four bytes
// of an RGBA8 target.
const DEPTH_VS = `#version 300 es
in vec3 position;
uniform mat4 viewProjection;
uniform vec4 depthRow;
out float vDistance;
void main() {
  gl_Position = viewProjection * vec4(position, 1.0);
  vDistance = dot(depthRow.xyz, position) + depthRow.w;
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
in float vDistance;
uniform float far;
out vec4 color;
void main() {
  float v = clamp(vDistance / far, 0.0, 0.9999);
  vec4 enc = fract(vec4(1.0, 255.0, 65025.0, 16581375.0) * v);
  enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  color = enc;
}`;

/** Bytes of the depth pass back to a distance; Infinity where nothing was drawn. */
export function decodeDistance(r: number, g: number, b: number, a: number, far: number): number {
  if (r === 255 && g === 255 && b === 255 && a === 255) return Infinity;
  return (r / 255 + g / 65025 + b / 16581375 + a / 4228250625) * far;
}

const BACKGROUND = [0.16, 0.17, 0.19, 1] as const;
/** Back faces: their colour times this reddish tint. */
const BACK_TINT = [0.62, 0.43, 0.41];
const EDGE = [0.08, 0.09, 0.1, 1];
/** Edges in wireframe, light on the dark background. */
const WIRE = [0.78, 0.8, 0.84, 1];
/** Templated nodes' wire (ADR 0022): grey, a reference behind the display geometry. */
const TEMPLATE = [0.42, 0.44, 0.48, 1];
const POINT = [0.95, 0.85, 0.3, 1];
const GRID = [0.26, 0.27, 0.3, 1];
/** The border of the UV view's 0..1 square. */
const UV_FRAME = [0.55, 0.57, 0.62, 1];
/** The grid's axes, in the gizmo's colours: X red, Y green (orthographic views only), Z blue. */
const X_AXIS = [0.94, 0.48, 0.45, 1];
const Y_AXIS = [0.56, 0.82, 0.5, 1];
const Z_AXIS = [0.44, 0.66, 0.93, 1];
const SELECTED_FACE = [1, 0.55, 0.1, 0.55];
const SELECTED_POINT = [1, 0.55, 0.1, 1];

/** The display options the renderer acts on. */
/** What the renderer draws besides the mesh's edges: every point, and faces by shading (ADR 0018). */
export type RendererDisplay = {
  readonly points: boolean;
  readonly shading: Shading;
  /** Tile faces with the uv checker, where the mesh has uv (ADR 0025). */
  readonly checker: boolean;
  /** The UV view (ADR 0025): the uv square's grid instead of the ground grid, no template. */
  readonly uvView: boolean;
};

export type Renderer = {
  /** Replace what is drawn. */
  setMesh(buffers: MeshBuffers): void;
  /** Replace the highlight drawn over the selected elements. */
  setHighlight(buffers: HighlightBuffers): void;
  /** Replace the templated nodes' wire (ADR 0022): segment ends, `xyz` each. */
  setTemplate(lines: Float32Array): void;
  /** What to draw besides the mesh (ADR 0018): every point or only loose ones. */
  setDisplay(display: RendererDisplay): void;
  /** Draw one frame into the current drawing buffer. */
  draw(camera: Camera, width: number, height: number): void;
  /** The distance to the nearest face at every pixel of a `width × height` view (ADR 0018), read back from an offscreen pass. */
  readDepth(camera: Camera, width: number, height: number): DepthMap;
  dispose(): void;
};

/** A vertex array bound to one program: its own attribute state, so nothing leaks between draws. */
type Drawable = { readonly info: twgl.VertexArrayInfo; readonly buffers: twgl.BufferInfo; readonly count: number };

export function createRenderer(gl: WebGL2RenderingContext): Renderer {
  const shaded = twgl.createProgramInfo(gl, [SHADED_VS, SHADED_FS]);
  const flat = twgl.createProgramInfo(gl, [FLAT_VS, FLAT_FS]);
  const colored = twgl.createProgramInfo(gl, [COLORED_VS, COLORED_FS]);
  const depthProgram = twgl.createProgramInfo(gl, [DEPTH_VS, DEPTH_FS]);
  let depthFaces: Drawable | undefined;
  let depthTarget: { framebuffer: WebGLFramebuffer; texture: WebGLTexture; renderbuffer: WebGLRenderbuffer; width: number; height: number } | undefined;

  function depthTargetFor(width: number, height: number) {
    if (depthTarget !== undefined && depthTarget.width === width && depthTarget.height === height) return depthTarget;
    if (depthTarget !== undefined) {
      gl.deleteFramebuffer(depthTarget.framebuffer);
      gl.deleteTexture(depthTarget.texture);
      gl.deleteRenderbuffer(depthTarget.renderbuffer);
    }
    const texture = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const renderbuffer = gl.createRenderbuffer() as WebGLRenderbuffer;
    gl.bindRenderbuffer(gl.RENDERBUFFER, renderbuffer);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const framebuffer = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, renderbuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    depthTarget = { framebuffer, texture, renderbuffer, width, height };
    return depthTarget;
  }
  const grid = groundGrid(10, 1);
  const gridLines = lineDrawable(gl, flat, grid.lines);
  const xAxis = lineDrawable(gl, flat, grid.xAxis);
  const yAxis = lineDrawable(gl, flat, grid.yAxis);
  const zAxis = lineDrawable(gl, flat, grid.zAxis);
  const square = uvGrid();
  const uvLines = lineDrawable(gl, flat, square.lines);
  const uvFrame = lineDrawable(gl, flat, square.frame);
  let meshHasUv = false;
  let faces: Drawable | undefined;
  let edges: Drawable | undefined;
  let curves: Drawable | undefined;
  let points: Drawable | undefined;
  let allPoints: Drawable | undefined;
  let display: RendererDisplay = { points: false, shading: "shadedWire", checker: false, uvView: false };
  let template: Drawable | undefined;
  let highlightFaces: Drawable | undefined;
  let highlightLines: Drawable | undefined;
  let highlightPoints: Drawable | undefined;
  const owned: Drawable[] = [];

  function release(): void {
    for (const drawable of owned) deleteDrawable(gl, drawable);
    owned.length = 0;
  }

  function track(drawable: Drawable | undefined): Drawable | undefined {
    if (drawable !== undefined) owned.push(drawable);
    return drawable;
  }

  return {
    setMesh(buffers) {
      release();
      meshHasUv = buffers.triangleUvs.length > 0;
      const triangleCorners = buffers.trianglePositions.length / 3;
      faces = track(
        triangleCorners === 0
          ? undefined
          : {
              ...vertexArray(gl, shaded, {
                position: { numComponents: 3, data: buffers.trianglePositions },
                normal: { numComponents: 3, data: buffers.triangleNormals },
                color: { numComponents: 3, data: buffers.triangleColors },
                ...(buffers.triangleUvs.length === 0 ? {} : { uv: { numComponents: 2, data: buffers.triangleUvs } }),
              }),
              count: triangleCorners,
            },
      );
      edges = track(lineDrawable(gl, flat, buffers.edgePositions));
      const curveEnds = buffers.curvePositions.length / 3;
      curves = track(
        curveEnds === 0
          ? undefined
          : {
              ...vertexArray(gl, colored, {
                position: { numComponents: 3, data: buffers.curvePositions },
                color: { numComponents: 3, data: buffers.curveColors },
              }),
              count: curveEnds,
            },
      );
      points = track(lineDrawable(gl, flat, buffers.loosePointPositions));
      allPoints = track(lineDrawable(gl, flat, buffers.allPointPositions));
      depthFaces = track(lineDrawable(gl, depthProgram, buffers.trianglePositions));
    },

    setDisplay(next) {
      display = next;
    },

    setTemplate(lines) {
      if (template !== undefined) deleteDrawable(gl, template);
      template = lineDrawable(gl, flat, lines);
    },

    setHighlight(buffers) {
      for (const drawable of [highlightFaces, highlightLines, highlightPoints]) if (drawable !== undefined) deleteDrawable(gl, drawable);
      highlightFaces = lineDrawable(gl, flat, buffers.trianglePositions);
      highlightLines = lineDrawable(gl, flat, buffers.linePositions);
      highlightPoints = lineDrawable(gl, flat, buffers.pointPositions);
    },

    draw(camera, width, height) {
      gl.viewport(0, 0, width, height);
      gl.clearColor(...BACKGROUND);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);

      const viewProjection = mat4.multiply(mat4.create(), projectionMatrix(camera, width / Math.max(1, height)), viewMatrix(camera));

      gl.useProgram(flat.program);
      if (display.uvView) {
        drawFlat(gl, flat, uvLines, viewProjection, GRID, gl.LINES);
        drawFlat(gl, flat, uvFrame, viewProjection, UV_FRAME, gl.LINES);
      } else {
        drawFlat(gl, flat, gridLines, viewProjection, GRID, gl.LINES);
        drawFlat(gl, flat, xAxis, viewProjection, X_AXIS, gl.LINES);
        drawFlat(gl, flat, zAxis, viewProjection, Z_AXIS, gl.LINES);
        if (camera.projection === "orthographic") drawFlat(gl, flat, yAxis, viewProjection, Y_AXIS, gl.LINES);
        drawFlat(gl, flat, template, viewProjection, TEMPLATE, gl.LINES);
      }

      const wireframe = display.shading === "wireframe";
      if (faces !== undefined && !wireframe) {
        // Push faces back a little so their edges draw on top without z-fighting.
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1, 1);
        gl.useProgram(shaded.program);
        twgl.setBuffersAndAttributes(gl, shaded, faces.info);
        twgl.setUniforms(shaded, { viewProjection, eye: cameraEye(camera), backTint: BACK_TINT, checker: display.checker && meshHasUv ? 1 : 0 });
        twgl.drawBufferInfo(gl, faces.info, gl.TRIANGLES, faces.count);
        gl.bindVertexArray(null);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }

      gl.useProgram(flat.program);
      // Wireframe: every edge and curve, seen through the mesh.
      if (wireframe) gl.disable(gl.DEPTH_TEST);
      if (display.shading !== "shaded" || faces === undefined) drawFlat(gl, flat, edges, viewProjection, wireframe ? WIRE : EDGE, gl.LINES);
      if (curves !== undefined) {
        gl.useProgram(colored.program);
        twgl.setBuffersAndAttributes(gl, colored, curves.info);
        twgl.setUniforms(colored, { viewProjection });
        twgl.drawBufferInfo(gl, curves.info, gl.LINES, curves.count);
        gl.bindVertexArray(null);
        gl.useProgram(flat.program);
      }
      drawFlat(gl, flat, display.points ? allPoints : points, viewProjection, POINT, gl.POINTS);
      gl.enable(gl.DEPTH_TEST);

      // The selection, over the mesh: pulled towards the eye so it wins the depth test.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -1);
      drawFlat(gl, flat, highlightFaces, viewProjection, SELECTED_FACE, gl.TRIANGLES);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      drawFlat(gl, flat, highlightLines, viewProjection, SELECTED_POINT, gl.LINES);
      drawFlat(gl, flat, highlightPoints, viewProjection, SELECTED_POINT, gl.POINTS, 8);
      gl.enable(gl.DEPTH_TEST);
    },

    readDepth(camera, width, height) {
      const target = depthTargetFor(width, height);
      const far = camera.distance * 1000;
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, width, height);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      if (depthFaces !== undefined) {
        const viewProjection = mat4.multiply(mat4.create(), projectionMatrix(camera, width / Math.max(1, height)), viewMatrix(camera));
        gl.useProgram(depthProgram.program);
        twgl.setBuffersAndAttributes(gl, depthProgram, depthFaces.info);
        twgl.setUniforms(depthProgram, { viewProjection, far, depthRow: depthRow(camera) });
        twgl.drawBufferInfo(gl, depthFaces.info, gl.TRIANGLES, depthFaces.count);
        gl.bindVertexArray(null);
      }
      const bytes = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const depth = new Float32Array(width * height);
      for (let i = 0; i < depth.length; i++) depth[i] = decodeDistance(bytes[i * 4] as number, bytes[i * 4 + 1] as number, bytes[i * 4 + 2] as number, bytes[i * 4 + 3] as number, far);
      return { width, height, depth };
    },

    dispose() {
      release();
      if (template !== undefined) deleteDrawable(gl, template);
      if (depthTarget !== undefined) {
        gl.deleteFramebuffer(depthTarget.framebuffer);
        gl.deleteTexture(depthTarget.texture);
        gl.deleteRenderbuffer(depthTarget.renderbuffer);
      }
      gl.deleteProgram(depthProgram.program);
      for (const drawable of [gridLines, xAxis, yAxis, zAxis, uvLines, uvFrame, highlightFaces, highlightLines, highlightPoints]) if (drawable !== undefined) deleteDrawable(gl, drawable);
      gl.deleteProgram(shaded.program);
      gl.deleteProgram(flat.program);
      gl.deleteProgram(colored.program);
    },
  };
}

function vertexArray(gl: WebGL2RenderingContext, program: twgl.ProgramInfo, arrays: twgl.Arrays): Omit<Drawable, "count"> {
  const buffers = twgl.createBufferInfoFromArrays(gl, arrays);
  return { info: twgl.createVertexArrayInfo(gl, program, buffers), buffers };
}

/** Positions only, for lines or points; undefined when there is nothing to draw. */
function lineDrawable(gl: WebGL2RenderingContext, program: twgl.ProgramInfo, positions: Float32Array): Drawable | undefined {
  const count = positions.length / 3;
  if (count === 0) return undefined;
  return { ...vertexArray(gl, program, { position: { numComponents: 3, data: positions } }), count };
}

function deleteDrawable(gl: WebGL2RenderingContext, drawable: Drawable): void {
  if (drawable.info.vertexArrayObject !== undefined) gl.deleteVertexArray(drawable.info.vertexArrayObject);
  for (const attribute of Object.values(drawable.buffers.attribs ?? {})) {
    if (attribute.buffer !== undefined) gl.deleteBuffer(attribute.buffer);
  }
}

function drawFlat(
  gl: WebGL2RenderingContext,
  program: twgl.ProgramInfo,
  drawable: Drawable | undefined,
  viewProjection: mat4,
  color: readonly number[],
  mode: number,
  pointSize = 5,
): void {
  if (drawable === undefined) return;
  twgl.setBuffersAndAttributes(gl, program, drawable.info);
  twgl.setUniforms(program, { viewProjection, flatColor: color, pointSize });
  twgl.drawBufferInfo(gl, drawable.info, mode, drawable.count);
  gl.bindVertexArray(null);
}
