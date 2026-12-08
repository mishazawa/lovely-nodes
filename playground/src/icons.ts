import type { NodeType, NodeTypeRef } from "@lovely-nodes/core";

/**
 * The playground's own node type icons (ADR 0032): the library ships none, so
 * the playground names an id per type and draws each id on a small canvas.
 */
export const ICON_OF_TYPE: Readonly<Record<NodeTypeRef, IconId>> = {
  "ffmpeg::testsrc::v1": "source",
  "ffmpeg::sine::v1": "wave",
  "ffmpeg::input::v1": "file",
  "ffmpeg::output::v1": "file",
  "ffmpeg::hflip::v1": "flip",
  "ffmpeg::vflip::v1": "flip",
  "ffmpeg::transpose::v1": "rotate",
  "ffmpeg::scale::v1": "resize",
  "ffmpeg::crop::v1": "resize",
  "ffmpeg::trim::v1": "time",
  "ffmpeg::fps::v1": "time",
  "ffmpeg::overlay::v1": "layers",
  "ffmpeg::concat::v1": "layers",
  "ffmpeg::amix::v1": "wave",
  "ffmpeg::aconcat::v1": "wave",
  "ffmpeg::volume::v1": "wave",
  "ffmpeg::drawtext::v1": "text",
  "ffmpeg::block_begin::v1": "loop",
  "ffmpeg::block_end::v1": "loop",
  "core::subnet::v1": "layers",
};

export type IconId = "source" | "wave" | "file" | "flip" | "rotate" | "resize" | "time" | "layers" | "text" | "loop";

/** `nodeType` with the playground's icon id, when it has one. */
export function withIcon(nodeType: NodeType): NodeType {
  const icon = ICON_OF_TYPE[nodeType.type];
  return icon === undefined ? nodeType : { ...nodeType, icon };
}

/** Line drawings in a 20 × 20 box, one per id. */
const GLYPHS: Readonly<Record<IconId, (context: CanvasRenderingContext2D) => void>> = {
  source: (c) => {
    c.arc(10, 10, 6, 0, 2 * Math.PI);
  },
  wave: (c) => {
    c.moveTo(2, 10);
    c.bezierCurveTo(5, 2, 7, 2, 10, 10);
    c.bezierCurveTo(13, 18, 15, 18, 18, 10);
  },
  file: (c) => {
    c.rect(5, 3, 10, 14);
    c.moveTo(8, 8);
    c.lineTo(12, 8);
    c.moveTo(8, 12);
    c.lineTo(12, 12);
  },
  flip: (c) => {
    c.moveTo(10, 3);
    c.lineTo(10, 17);
    c.moveTo(7, 6);
    c.lineTo(3, 10);
    c.lineTo(7, 14);
    c.moveTo(13, 6);
    c.lineTo(17, 10);
    c.lineTo(13, 14);
  },
  rotate: (c) => {
    c.arc(10, 10, 6, 0.3, 1.7 * Math.PI);
    c.moveTo(16, 6);
    c.lineTo(16, 10);
    c.lineTo(12, 10);
  },
  resize: (c) => {
    c.rect(3, 3, 14, 14);
    c.moveTo(3, 11);
    c.lineTo(11, 11);
    c.lineTo(11, 3);
  },
  time: (c) => {
    c.arc(10, 10, 7, 0, 2 * Math.PI);
    c.moveTo(10, 6);
    c.lineTo(10, 10);
    c.lineTo(13, 12);
  },
  layers: (c) => {
    c.rect(3, 3, 10, 8);
    c.rect(7, 9, 10, 8);
  },
  text: (c) => {
    c.moveTo(4, 4);
    c.lineTo(16, 4);
    c.moveTo(10, 4);
    c.lineTo(10, 17);
  },
  loop: (c) => {
    c.arc(10, 10, 6, 0, 1.6 * Math.PI);
    c.moveTo(13, 2);
    c.lineTo(16, 5);
    c.lineTo(12, 7);
  },
};

const SIZE = 40;
const drawn = new Map<string, HTMLCanvasElement>();

/** The playground's `nodeIcon`: each id drawn once on a 40 px canvas, light lines on clear. */
export function playgroundNodeIcon(id: string): CanvasImageSource | null {
  const cached = drawn.get(id);
  if (cached !== undefined) return cached;
  if (!Object.hasOwn(GLYPHS, id)) return null;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.scale(SIZE / 20, SIZE / 20);
  context.strokeStyle = "#d8dde6";
  context.lineWidth = 1.6;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  GLYPHS[id as IconId](context);
  context.stroke();
  drawn.set(id, canvas);
  return canvas;
}
