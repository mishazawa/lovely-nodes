import type { NodeTypeRef, ParmValue } from "@lovely-nodes/core";

/** Turns a node's parms into its filter text, e.g. `hflip` or `scale=w=320:h=240`. */
export type Emitter = (parms: Readonly<Record<string, ParmValue>>) => string;

/** The generic emitter: `name=k=v:k=v` over the given parms, in that order. */
export function optionsFilter(filterName: string, parmNames: readonly string[]): Emitter {
  return (parms) => {
    const options: string[] = [];
    for (const name of parmNames) options.push(`${name}=${String(parms[name])}`);
    return options.length === 0 ? filterName : `${filterName}=${options.join(":")}`;
  };
}

/** Node types stay data; how each one becomes filter text lives here. */
export const emitters: Readonly<Record<NodeTypeRef, Emitter>> = {
  "ffmpeg::testsrc::v1": optionsFilter("testsrc2", ["size", "rate", "duration"]),
  "ffmpeg::hflip::v1": optionsFilter("hflip", []),
};

/** The filter text for a node, or undefined when its type has no emitter. */
export function emitFilter(nodeType: NodeTypeRef, parms: Readonly<Record<string, ParmValue>>): string | undefined {
  const emitter = Object.hasOwn(emitters, nodeType) ? emitters[nodeType] : undefined;
  return emitter === undefined ? undefined : emitter(parms);
}
