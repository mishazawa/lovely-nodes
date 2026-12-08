// Point and primitive numbers on a 2D canvas over the view: placed by `numberLabels`,
// those behind the mesh left out unless shading is wireframe (`visibleLabels`, from the
// renderer's depth pass).
import type { Geometry } from "../geometry/index.js";
import type { Camera } from "./camera.js";
import type { DisplayOptions } from "./displayOptions.js";
import type { DepthMap } from "./hiddenLabels.js";
import { visibleLabels } from "./hiddenLabels.js";
import { numberLabels, projectPoints, screenView } from "./picking.js";

/** Most element numbers drawn at once; past it the screen is unreadable anyway. */
const MAX_LABELS = 2000;
const LABEL_COLORS = { point: "#ffd180", primitive: "#80d8ff" } as const;

export type LabelFrame = {
  readonly geometry: Geometry | undefined;
  /** The number shown for each point of `geometry`, when not its own (the UV view). */
  readonly pointNumbers?: Int32Array | undefined;
  readonly camera: Camera;
  readonly display: DisplayOptions;
  /** The view in CSS pixels, its backing store in device pixels, and their ratio. */
  readonly cssWidth: number;
  readonly cssHeight: number;
  readonly width: number;
  readonly height: number;
  readonly ratio: number;
  /** The depth of what is drawn, read only when it is needed. */
  readonly readDepth: () => DepthMap;
};

export type LabelOverlay = {
  draw(frame: LabelFrame): void;
  dispose(): void;
};

export function mountLabelOverlay(container: HTMLElement): LabelOverlay {
  const labels = document.createElement("canvas");
  labels.className = "viewport-labels";
  container.append(labels);
  return {
    draw(frame) {
      const { geometry, camera, display, width, height, ratio, cssWidth, cssHeight } = frame;
      if (labels.width !== width || labels.height !== height) {
        labels.width = width;
        labels.height = height;
      }
      const context = labels.getContext("2d");
      context?.clearRect(0, 0, width, height);
      let count = 0;
      const shownNumbers = { point: display.pointNumbers, primitive: display.primitiveNumbers };
      if (context !== null && geometry !== undefined && (shownNumbers.point || shownNumbers.primitive)) {
        const view = screenView(camera, cssWidth, cssHeight);
        const projected = projectPoints(geometry, view, cssWidth, cssHeight);
        const depth = display.shading === "wireframe" ? undefined : frame.readDepth();
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.font = "10px ui-monospace, Menlo, monospace";
        context.textBaseline = "top";
        context.shadowColor = "#000";
        context.shadowBlur = 2;
        for (const type of ["point", "primitive"] as const) {
          if (!shownNumbers[type]) continue;
          const all = numberLabels(geometry, type, projected, view, cssWidth, cssHeight, MAX_LABELS, frame.pointNumbers);
          const shown = depth === undefined ? all : visibleLabels(all, depth, ratio);
          context.fillStyle = LABEL_COLORS[type];
          for (const label of shown) context.fillText(label.text, label.x, label.y);
          count += shown.length;
        }
        context.setTransform(1, 0, 0, 1, 0, 0);
      }
      labels.dataset["labels"] = String(count);
    },
    dispose: () => labels.remove(),
  };
}
