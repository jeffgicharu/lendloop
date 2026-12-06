import { LIMITS } from "./catalog";
import { appError } from "./errors";

/** Trims and length-checks free text. Throws an INVALID error with a readable message. */
export function cleanText(
  value: string,
  field: string,
  { min = 0, max }: { min?: number; max: number },
): string {
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length < min) {
    throw appError("INVALID", min === 1 ? `${field} is required.` : `${field} needs at least ${min} characters.`);
  }
  if (text.length > max) {
    throw appError("INVALID", `${field} can be at most ${max} characters.`);
  }
  return text;
}

/** Descriptions keep their line breaks; only trailing space is trimmed. */
export function cleanMultiline(value: string, field: string, max: number): string {
  const text = value.replace(/\r\n/g, "\n").trim();
  if (text.length > max) {
    throw appError("INVALID", `${field} can be at most ${max} characters.`);
  }
  return text;
}

export function cleanToolFields(args: { name: string; description: string }) {
  return {
    name: cleanText(args.name, "Name", { min: LIMITS.toolNameMin, max: LIMITS.toolNameMax }),
    description: cleanMultiline(args.description, "Description", LIMITS.descriptionMax),
  };
}
