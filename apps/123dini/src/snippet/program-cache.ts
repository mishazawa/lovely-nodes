// The one side effect of the compiler: a module-level cache of built program
// factories, so recompiling the same snippet (every cook of a wrangle) reuses the
// function `new Function` made and the JIT has warmed up. Keyed by the
// preprocessed source and its options plus the binding signature (names and
// types); the generated JS is a function of exactly those. Bounded: least
// recently used entries are dropped past MAX_ENTRIES.
import type { ProgramFactory } from "./generate.js";

const MAX_ENTRIES = 64;

const cache = new Map<string, ProgramFactory>();

/** The factory for `key`, built from `source` on a miss. */
export function cachedFactory(key: string, source: string): ProgramFactory {
  const found = cache.get(key);
  if (found !== undefined) {
    cache.delete(key);
    cache.set(key, found);
    return found;
  }
  const factory = new Function("ctx", source) as ProgramFactory;
  cache.set(key, factory);
  if (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next();
    if (oldest.done !== true) cache.delete(oldest.value);
  }
  return factory;
}

/** Entries in the cache (tests). */
export function programCacheSize(): number {
  return cache.size;
}
