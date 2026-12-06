import type { RewritePass } from "@lovely-nodes/core";
import { d4FusionPass } from "./d4-fusion.js";

/** The ffmpeg adapter's rewrite passes (ADR 0011), in the order each round runs them. */
export const ffmpegRewritePasses: readonly RewritePass[] = [d4FusionPass];
