import { toSafeError } from "./errors";
import {
  base64ByteLength,
  base64ToBytes,
  isReceiptPath,
  MAX_RECEIPT_BYTES,
  newReceiptPath,
  RECEIPT_BUCKET,
  receiptTypeFor,
} from "./receipt-path";
import { supabase } from "./supabase";

// Receipt photos live in a private Storage bucket, one folder per user. The
// database row only stores the path; opening a receipt asks for a link that
// stops working after a few minutes.

const TOO_BIG = "That photo is too large. Try a smaller one.";

/** Uploads a picker photo (base64) and returns the path to store on the transaction. */
export async function uploadReceipt(
  uid: string,
  base64: string,
  mimeType?: string | null
): Promise<string> {
  if (base64ByteLength(base64) > MAX_RECEIPT_BYTES) throw new Error(TOO_BIG);

  const { ext, contentType } = receiptTypeFor(mimeType);
  const path = newReceiptPath(uid, ext);

  const { error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .upload(path, base64ToBytes(base64), { contentType, upsert: false });
  if (error) throw toSafeError(error, "Couldn't upload the photo. Try again.");
  return path;
}

/** A short-lived link for showing a receipt. Throws a readable error on failure. */
export async function receiptUrl(path: string, seconds = 300): Promise<string> {
  if (!isReceiptPath(path)) throw new Error("That receipt isn't available.");
  const { data, error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(path, seconds);
  if (error || !data?.signedUrl) {
    throw toSafeError(error, "Couldn't open that receipt. Try again.");
  }
  return data.signedUrl;
}

/**
 * Removes a file. Best effort by design: a failure here must never stop a
 * transaction from being deleted, and an orphaned private file is harmless.
 */
export async function removeReceipt(path: string | null | undefined): Promise<void> {
  if (!isReceiptPath(path)) return;
  try {
    await supabase.storage.from(RECEIPT_BUCKET).remove([path]);
  } catch {
    // Nothing useful to do; see above.
  }
}
