// The WebGL2 edge: uploads MeshBuffers and draws them with a camera. Shaded faces
// (flat normals, light from the eye, both sides lit), edges on top, loose points as
// dots, and the ground grid. Every decision about what to draw is in meshBuffers,
// groundGrid and camera; this file only talks to WebGL through twgl.
import * as twgl from "twgl.js";
import { mat4 } from "gl-matrix";
import { cameraEye, projectionMatrix, viewMatrix, type Camera } from "./camera.js";
import { groundGrid } from "./groundGrid.js";
import type { HighlightBuffers, MeshBuffers } from "./meshBuffers.js";

const SHADED_VS = `#version 300 es
in vec3 position;
in vec3 normal;
uniform mat4 viewProjection;
out vec3 vNormal;
out vec3 vPosition;
void main() {
  vNormal = normal;
  vPosition = position;
  gl_Position = viewProjection * vec4(position, 1.0);
}`;

const SHADED_FS = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPosition;
uniform vec3 eye;
uniform vec3 frontColor;
uniform vec3 backColor;
out vec4 color;
void main() {
  vec3 toEye = normalize(eye - vPosition);
  float facing = dot(vNormal, toEye);
  vec3 base = facing >= 0.0 ? frontColor : backColor;
  // A headlight: lit by how squarely the face looks at the eye, either side.
  float light = 0.25 + 0.75 * abs(facing);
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

const FLAT_FS = `#version 300 es
precision highp float;
uniform vec4 flatColor;
out vec4 color;
void main() {
  color = flatColor;
}`;

const BACKGROUND = [0.16, 0.17, 0.19, 1] as const;
const FRONT = [0.72, 0.74, 0.78];
const BACK = [0.45, 0.32, 0.32];
const EDGE = [0.08, 0.09, 0.1, 1];
const POINT = [0.95, 0.85, 0.3, 1];
const GRID = [0.26, 0.27, 0.3, 1];
const AXES = [0.38, 0.4, 0.44, 1];
const SELECTED_FACE = [1, 0.55, 0.1, 0.55];
const SELECTED_POINT = [1, 0.55, 0.1, 1];

export type Renderer = {
  /** Replace what is drawn. */
  setMesh(buffers: MeshBuffers): void;
  /** Replace the highlight drawn over the selected elements. */
  setHighlight(buffers: HighlightBuffers): void;
  /** Draw one frame into the current drawing buffer. */
  draw(camera: Camera, width: number, height: number): void;
  dispose(): void;
};

/** A vertex array bound to one program: its own attribute state, so nothing leaks between draws. */
type Drawable = { readonly info: twgl.VertexArrayInfo; readonly buffers: twgl.BufferInfo; readonly count: number };

export function createRenderer(gl: WebGL2RenderingContext): Renderer {
  const shaded = twgl.createProgramInfo(gl, [SHADED_VS, SHADED_FS]);
  const flat = twgl.createProgramInfo(gl, [FLAT_VS, FLAT_FS]);
  const grid = groundGrid(10, 1);
  const gridLines = lineDrawable(gl, flat, grid.lines);
  const gridAxes = lineDrawable(gl, flat, grid.axes);
  let faces: Drawable | undefined;
  let edges: Drawable | undefined;
  let points: Drawable | undefined;
  let highlightFaces: Drawable | undefined;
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
      const triangleCorners = buffers.trianglePositions.length / 3;
      faces = track(
        triangleCorners === 0
          ? undefined
          : {
              ...vertexArray(gl, shaded, {
                position: { numComponents: 3, data: buffers.trianglePositions },
                normal: { numComponents: 3, data: buffers.triangleNormals },
              }),
              count: triangleCorners,
            },
      );
      edges = track(lineDrawable(gl, flat, buffers.edgePositions));
      points = track(lineDrawable(gl, flat, buffers.loosePointPositions));
    },

    setHighlight(buffers) {
      for (const drawable of [highlightFaces, highlightPoints]) if (drawable !== undefined) deleteDrawable(gl, drawable);
      highlightFaces = lineDrawable(gl, flat, buffers.trianglePositions);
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
      drawFlat(gl, flat, gridLines, viewProjection, GRID, gl.LINES);
      drawFlat(gl, flat, gridAxes, viewProjection, AXES, gl.LINES);

      if (faces !== undefined) {
        // Push faces back a little so their edges draw on top without z-fighting.
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1, 1);
        gl.useProgram(shaded.program);
        twgl.setBuffersAndAttributes(gl, shaded, faces.info);
        twgl.setUniforms(shaded, { viewProjection, eye: cameraEye(camera), frontColor: FRONT, backColor: BACK });
        twgl.drawBufferInfo(gl, faces.info, gl.TRIANGLES, faces.count);
        gl.bindVertexArray(null);
        gl.disable(gl.POLYGON_OFFSET_FILL);
      }

      gl.useProgram(flat.program);
      drawFlat(gl, flat, edges, viewProjection, EDGE, gl.LINES);
      drawFlat(gl, flat, points, viewProjection, POINT, gl.POINTS);

      // The selection, over the mesh: pulled towards the eye so it wins the depth test.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -1);
      drawFlat(gl, flat, highlightFaces, viewProjection, SELECTED_FACE, gl.TRIANGLES);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      drawFlat(gl, flat, highlightPoints, viewProjection, SELECTED_POINT, gl.POINTS, 8);
      gl.enable(gl.DEPTH_TEST);
    },

    dispose() {
      release();
      for (const drawable of [gridLines, gridAxes, highlightFaces, highlightPoints]) if (drawable !== undefined) deleteDrawable(gl, drawable);
      gl.deleteProgram(shaded.program);
      gl.deleteProgram(flat.program);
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
