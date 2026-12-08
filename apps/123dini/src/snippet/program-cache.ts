// The one side effect of the compiler: a module-level cache of built program
// factories (snippets and parm expressions), so recompiling the same snippet (every cook of a wrangle) reuses the
// function `new Function` made and the JIT has warmed up. Keyed by the generated
// JS, the only input of the built function: two snippets that generate the same
// code share it, and nothing else can make them differ. Bounded: least recently
// used entries are dropped past MAX_ENTRIES.
import type { ExpressionFactory, ProgramFactory } from "./generate.js";

const MAX_ENTRIES = 64;

const cache = new Map<string, unknown>();

/** The factory built from `source` (the generated JS body of a snippet), built on a miss. */
export function cachedFactory(source: string): ProgramFactory {
  return built(source) as ProgramFactory;
}

/** The same for a parm expression's generated body (generateExpressionProgram). */
export function cachedExpressionFactory(source: string): ExpressionFactory {
  return built(source) as ExpressionFactory;
}

/** `new Function("ctx", source)`, built once per source. */
function built(source: string): unknown {
  const found = cache.get(source);
  if (found !== undefined) {
    cache.delete(source);
    cache.set(source, found);
    return found;
  }
  const factory: unknown = new Function("ctx", source);
  cache.set(source, factory);
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next();
    if (oldest.done !== true) cache.delete(oldest.value);
  }
  return factory;
}
