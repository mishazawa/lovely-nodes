/**
 * Parm references in an expression's text (ADR 0023): `(ch path)`. Core reads
 * nothing else in that text; strings, comments and operators are the adapter's.
 */

/** One `(ch path)` form: `start`/`end` span the whole form, parentheses included. */
export type ParmReference = { start: number; end: number; path: string };

const OPENING = "(ch";
const ESCAPE = "\\";

function isWhitespace(char: string): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f" || char === "\v";
}

function isPathChar(char: string): boolean {
  return /^[A-Za-z0-9_./]$/.test(char);
}

/**
 * The reference whose `(ch` starts at `start`, or null when the text there does
 * not fit the form: `(ch`, at least one whitespace, a path of `[A-Za-z0-9_./]`,
 * optional whitespace, `)`.
 */
function referenceAt(text: string, start: number): ParmReference | null {
  let index = start + OPENING.length;
  const afterOpening = index;
  while (index < text.length && isWhitespace(text.charAt(index))) index++;
  if (index === afterOpening) return null;

  const pathStart = index;
  while (index < text.length && isPathChar(text.charAt(index))) index++;
  if (index === pathStart) return null;
  const path = text.slice(pathStart, index);

  while (index < text.length && isWhitespace(text.charAt(index))) index++;
  if (text.charAt(index) !== ")") return null;
  return { start, end: index + 1, path };
}

/**
 * Every parm reference in `text`, in order. `\(ch` is not one; text that does not
 * fit the form is text, never an error.
 */
export function findReferences(text: string): ParmReference[] {
  const references: ParmReference[] = [];
  let index = text.indexOf(OPENING);
  while (index !== -1) {
    const escaped = index > 0 && text.charAt(index - 1) === ESCAPE;
    const reference = escaped ? null : referenceAt(text, index);
    if (reference === null) {
      index = text.indexOf(OPENING, index + 1);
    } else {
      references.push(reference);
      index = text.indexOf(OPENING, reference.end);
    }
  }
  return references;
}

function unescapeReferences(text: string): string {
  return text.split(ESCAPE + OPENING).join(OPENING);
}

/**
 * The adapter's helper: `text` with each reference replaced by what `replace`
 * returns for it, and each `\(ch` turned into `(ch`. Every other `\` is left as is.
 */
export function substituteReferences(text: string, replace: (reference: ParmReference) => string): string {
  let result = "";
  let copiedUpTo = 0;
  for (const reference of findReferences(text)) {
    result += unescapeReferences(text.slice(copiedUpTo, reference.start));
    result += replace(reference);
    copiedUpTo = reference.end;
  }
  return result + unescapeReferences(text.slice(copiedUpTo));
}
