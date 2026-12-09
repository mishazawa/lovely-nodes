// A node's cache entries by iteration context, bounded (ADR 0021): the entry cooked
// outside any loop (context ""), the entry of the first iteration (what a begin or
// metadata cooked from outside its loop shows, and what `detail()` reads first), and
// the entry of the last other iteration cooked. A loop of a thousand iterations keeps
// three entries per body node, not a thousand.

/** A value under the context key it was made in. */
type Keyed<T> = { readonly key: string; readonly value: T };

export type ContextSlots<T> = {
  readonly outside: T | undefined;
  readonly first: Keyed<T> | undefined;
  readonly last: Keyed<T> | undefined;
};

export function emptySlots<T>(): ContextSlots<T> {
  return { outside: undefined, first: undefined, last: undefined };
}

/** The value kept under `key`, if that is one of the kept contexts. */
export function slotOf<T>(slots: ContextSlots<T>, key: string): T | undefined {
  if (key === "") return slots.outside;
  if (slots.first?.key === key) return slots.first.value;
  if (slots.last?.key === key) return slots.last.value;
  return undefined;
}

/** The slots with `value` kept under `key`; `first` says whether the context is every loop's first iteration. */
export function withSlot<T>(slots: ContextSlots<T>, key: string, value: T, first: boolean): ContextSlots<T> {
  if (key === "") return { ...slots, outside: value };
  if (first) return { ...slots, first: { key, value } };
  return { ...slots, last: { key, value } };
}

/** How many values the slots keep. */
export function slotCount<T>(slots: ContextSlots<T>): number {
  return (slots.outside === undefined ? 0 : 1) + (slots.first === undefined ? 0 : 1) + (slots.last === undefined ? 0 : 1);
}
