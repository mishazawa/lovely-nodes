// printf-style formatting for `printf` and string conversions. C conversions
// %d %i %u %x %X %o %c %f %F %e %E %g %G %s %%, with flags `- + 0 space #`, width
// and precision. A vector or matrix argument prints as `{a,b,c}`, each component
// with the conversion (so `%g` of {1,2,3} is `{1,2,3}`). Values are what the
// generated code holds: numbers, strings, arrays (of numbers, vectors, strings,
// dicts) and dicts (`Map`s of tagged values). A width past MAX_STRING_LENGTH stops
// the run; a number's precision is cut to 100 digits (JS formats no more).
import { MAX_STRING_LENGTH, runLimit } from "./runtime-limits.js";

type Spec = {
  flags: string;
  width: number | undefined;
  precision: number | undefined;
  conversion: string;
};

const SPEC = /%([-+ 0#]*)(\d+)?(?:\.(\d*))?([diuxXocfFeEgGs%])/g;

/** `format` with each `%` conversion replaced by the next argument; a missing argument prints nothing. */
export function formatPrintf(format: string, args: readonly unknown[]): string {
  let next = 0;
  return format.replace(SPEC, (_match, flags: string, width?: string, precision?: string, conversion = "s") => {
    if (conversion === "%") return "%";
    const spec: Spec = {
      flags,
      width: width === undefined ? undefined : Number(width),
      precision: precision === undefined ? undefined : Number(precision === "" ? "0" : precision),
      conversion,
    };
    if ((spec.width ?? 0) > MAX_STRING_LENGTH) runLimit(`a printf width would grow past ${MAX_STRING_LENGTH} characters`);
    const value = args[next++];
    return formatValue(spec, value);
  });
}

function formatValue(spec: Spec, value: unknown): string {
  return pad(spec, formatUnpadded(spec, value));
}

/** A value without the width: arrays (of vectors too) as `{a,b}`, dicts as `{"key":value}`, sorted by key. */
function formatUnpadded(spec: Spec, value: unknown): string {
  const inner: Spec = { ...spec, width: undefined };
  if (Array.isArray(value)) return `{${value.map((element: unknown) => formatUnpadded(inner, element)).join(",")}}`;
  if (value instanceof Map) {
    const entries = [...(value as Map<string, { value: unknown }>).entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const shown = { ...inner, conversion: "s" === spec.conversion ? "g" : spec.conversion };
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${formatUnpadded(shown, entry.value)}`).join(",")}}`;
  }
  if (typeof value === "object" && value !== null) {
    return `{${Object.values(value).map((member: unknown) => formatUnpadded(inner, member)).join(",")}}`;
  }
  return formatScalar(spec, value);
}

function formatScalar(spec: Spec, value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return formatString(spec, value);
  if (typeof value !== "number") return String(value);
  return formatNumber(spec, value);
}

function formatString(spec: Spec, value: string): string {
  if (spec.conversion === "s" || spec.conversion === "c") {
    return spec.precision === undefined ? value : value.slice(0, spec.precision);
  }
  return formatNumber(spec, Number(value) || 0);
}

function formatNumber(given: Spec, value: number): string {
  const spec = given.precision === undefined || given.precision <= 100 ? given : { ...given, precision: 100 };
  switch (spec.conversion) {
    case "d":
    case "i":
    case "u":
      return signed(spec, value, (v) => String(Math.trunc(Math.abs(v))));
    case "x":
      return (Math.trunc(value) >>> 0).toString(16);
    case "X":
      return (Math.trunc(value) >>> 0).toString(16).toUpperCase();
    case "o":
      return (Math.trunc(value) >>> 0).toString(8);
    case "c":
      return String.fromCodePoint(Math.max(0, Math.trunc(value)) % 0x110000);
    case "f":
    case "F":
      return signed(spec, value, (v) => v.toFixed(spec.precision ?? 6));
    case "e":
    case "E": {
      const text = signed(spec, value, (v) => exponential(v, spec.precision ?? 6));
      return spec.conversion === "E" ? text.toUpperCase() : text;
    }
    case "g":
    case "G": {
      const text = signed(spec, value, (v) => general(v, spec.precision ?? 6, spec.flags.includes("#")));
      return spec.conversion === "G" ? text.toUpperCase() : text;
    }
    default:
      return formatG(value);
  }
}

/** A number as `%g` prints it: 6 significant digits, trailing zeros dropped. */
export function formatG(value: number): string {
  if (Number.isNaN(value)) return "nan";
  if (!Number.isFinite(value)) return value < 0 ? "-inf" : "inf";
  const text = general(Math.abs(value), 6, false);
  return value < 0 || Object.is(value, -0) ? `-${text}` : text;
}

/** Sign handling around a formatter of the absolute value; nan and inf as C prints them. */
function signed(spec: Spec, value: number, body: (absolute: number) => string): string {
  const negative = value < 0 || Object.is(value, -0);
  let text: string;
  if (Number.isNaN(value)) text = "nan";
  else if (!Number.isFinite(value)) text = "inf";
  else text = body(Math.abs(value));
  if (negative && text !== "nan") return `-${text}`;
  if (spec.flags.includes("+")) return `+${text}`;
  if (spec.flags.includes(" ")) return ` ${text}`;
  return text;
}

/** C's `%e` body: `d.ddde+XX`, exponent at least two digits. */
function exponential(value: number, precision: number): string {
  const [mantissa, exponent = "0"] = value.toExponential(precision).split("e");
  const sign = exponent.startsWith("-") ? "-" : "+";
  const digits = exponent.replace(/^[-+]/, "").padStart(2, "0");
  return `${mantissa}e${sign}${digits}`;
}

/** C's `%g` body for a non-negative finite value. */
function general(value: number, precision: number, keepZeros: boolean): string {
  const p = precision === 0 ? 1 : precision;
  if (value === 0) return keepZeros ? (0).toFixed(p - 1) : "0";
  const exponent = Number(value.toExponential(p - 1).split("e")[1]);
  const text = exponent < -4 || exponent >= p ? exponential(value, p - 1) : value.toFixed(p - 1 - exponent);
  return keepZeros ? text : stripZeros(text);
}

function stripZeros(text: string): string {
  const e = text.indexOf("e");
  const mantissa = e < 0 ? text : text.slice(0, e);
  const rest = e < 0 ? "" : text.slice(e);
  if (!mantissa.includes(".")) return text;
  return mantissa.replace(/\.?0+$/, "") + rest;
}

function pad(spec: Spec, text: string): string {
  const width = spec.width ?? 0;
  if (text.length >= width) return text;
  if (spec.flags.includes("-")) return text.padEnd(width, " ");
  const numeric = /^[-+ ]?[0-9]/.test(text) && spec.conversion !== "s";
  if (spec.flags.includes("0") && numeric) {
    const sign = /^[-+ ]/.test(text) ? text.charAt(0) : "";
    return sign + text.slice(sign.length).padStart(width - sign.length, "0");
  }
  return text.padStart(width, " ");
}
