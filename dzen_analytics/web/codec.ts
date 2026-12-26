// JSON that keeps the types IndexedDB keeps and JSON loses.
const TAG = "$dz";

function replacer(this: Record<string, unknown>, key: string, value: unknown): unknown {
  const raw = this[key];
  if (raw instanceof Date) return { [TAG]: "date", v: raw.getTime() };
  if (raw instanceof Map) return { [TAG]: "map", v: [...raw] };
  if (raw instanceof Set) return { [TAG]: "set", v: [...raw] };
  if (typeof raw === "number" && !Number.isFinite(raw)) return { [TAG]: "num", v: String(raw) };
  return value;
}

function reviver(_key: string, value: unknown): unknown {
  if (!value || typeof value !== "object" || !(TAG in value)) return value;
  const { [TAG]: type, v } = value as { [TAG]: string; v: never };
  if (type === "date") return new Date(v);
  if (type === "map") return new Map(v);
  if (type === "set") return new Set(v);
  if (type === "num") return Number(v);
  return value;
}

export const encode = (value: unknown): string => JSON.stringify(value, replacer) ?? "null";
export const decode = (text: string): unknown => JSON.parse(text, reviver);
