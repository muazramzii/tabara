// The parts of receipt handling that need no network: where a photo is filed,
// what type it is, and turning the picker's base64 into bytes. Kept free of
// React Native and Supabase imports so it can be tested under Node.
//
// The path rules here mirror transactions_receipt_path_chk in
// supabase/migrations/20261218100000_receipt_attachments.sql and
// 20261219100000_receipt_pdf.sql. Change both
// together.

export const RECEIPT_BUCKET = "receipts";

/** Matches the bucket's own limit. Checked here first so nobody waits for a refusal. */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export type ReceiptType = { ext: "jpg" | "png" | "webp" | "pdf"; contentType: string };

/**
 * Picks the stored type from what the picker reports. A PDF stays a PDF; anything
 * other than PNG or WebP is stored as JPEG: with quality below 1 the picker re-encodes photos
 * (including iPhone HEIC) as JPEG, so that is what the bytes are.
 */
export function receiptTypeFor(mime: string | null | undefined): ReceiptType {
  const m = (mime ?? "").toLowerCase();
  if (m === "application/pdf") return { ext: "pdf", contentType: "application/pdf" };
  if (m === "image/png") return { ext: "png", contentType: "image/png" };
  if (m === "image/webp") return { ext: "webp", contentType: "image/webp" };
  return { ext: "jpg", contentType: "image/jpeg" };
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** `<user id>/<random name>.<ext>`. The folder is what the storage policies check. */
export function newReceiptPath(
  uid: string,
  ext: ReceiptType["ext"],
  random: () => number = Math.random
): string {
  let name = "";
  for (let i = 0; i < 20; i++) name += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return `${uid}/${name}.${ext}`;
}

const PATH_RE = /^[0-9a-fA-F-]{36}\/[A-Za-z0-9_-]{8,64}\.(jpg|png|webp|pdf)$/;

/** True for a well-formed path, and, when `uid` is given, only for that user's folder. */
export function isReceiptPath(path: unknown, uid?: string): path is string {
  if (typeof path !== "string" || !PATH_RE.test(path)) return false;
  return uid === undefined || path.split("/")[0] === uid;
}

/** True when the stored file is a PDF rather than a photo. */
export function isPdfPath(path: unknown): boolean {
  return isReceiptPath(path) && path.endsWith(".pdf");
}

/** Size of the decoded bytes, without decoding. */
export function base64ByteLength(b64: string): number {
  const clean = b64.replace(/\s/g, "");
  if (clean.length === 0) return 0;
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - pad;
}

const LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (let i = 0; i < chars.length; i++) t[chars.charCodeAt(i)] = i;
  // URL-safe variants, in case a picker ever returns them.
  t["-".charCodeAt(0)] = 62;
  t["_".charCodeAt(0)] = 63;
  return t;
})();

/** Decodes base64 without relying on `atob`, which not every runtime provides. */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s/g, "").replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const v = code < 128 ? LOOKUP[code] : -1;
    if (v < 0) throw new Error("Not valid base64.");
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buffer >> bits) & 0xff;
      buffer &= (1 << bits) - 1;
    }
  }
  return out.subarray(0, o);
}
