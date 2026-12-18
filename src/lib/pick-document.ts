import * as DocumentPicker from "expo-document-picker";
import { readAsStringAsync, EncodingType } from "expo-file-system/legacy";
import { base64ByteLength } from "./receipt-path";
import type { ScanFile } from "./scan-rules";

// What the scanner reads. HEIC is left out on purpose: the photo picker turns
// camera photos into JPEG, but a HEIC file chosen here would be stored as bytes
// that no longer match its type.
const TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];

/** The scanner takes about 4.5 MB of file; this stays under it. */
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;

export type PickedDocument =
  | { ok: true; file: ScanFile }
  | { ok: false; reason: "canceled" | "too_large" | "unsupported" | "unreadable" };

/** Lets the person choose a PDF or an image from Files, and reads it. */
export async function pickDocument(): Promise<PickedDocument> {
  let result: DocumentPicker.DocumentPickerResult;
  try {
    result = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: true, multiple: false });
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  if (result.canceled || !result.assets?.length) return { ok: false, reason: "canceled" };

  const asset = result.assets[0];
  const mime = (asset.mimeType ?? "").toLowerCase();
  if (!TYPES.includes(mime)) return { ok: false, reason: "unsupported" };
  if (typeof asset.size === "number" && asset.size > MAX_DOCUMENT_BYTES) return { ok: false, reason: "too_large" };

  try {
    const base64 = await readAsStringAsync(asset.uri, { encoding: EncodingType.Base64 });
    if (base64ByteLength(base64) > MAX_DOCUMENT_BYTES) return { ok: false, reason: "too_large" };
    return { ok: true, file: { base64, mime, uri: asset.uri, name: asset.name } };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

/** What to tell the person when a file could not be used. */
export function documentProblem(reason: "too_large" | "unsupported" | "unreadable"): { title: string; message: string } {
  switch (reason) {
    case "too_large":
      return { title: "File is too large", message: "Please choose a file smaller than 4 MB." };
    case "unsupported":
      return { title: "File type not supported", message: "Please choose a PDF or a JPEG, PNG or WebP image." };
    default:
      return { title: "File could not be read", message: "That file could not be opened. Please choose a different one." };
  }
}
