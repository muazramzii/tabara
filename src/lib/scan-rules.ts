// When a scanned file is trusted enough to be saved without being looked at.
// Kept free of React Native so it can be tested.
//
// Saving straight away is only for a clear read: a total that was found and a
// reading the model is not unsure about. Anything else goes to the person to
// check first, so a wrong number or a wrong direction (money in against money
// out) never lands unseen.

/** Below this the reading is treated as shaky. */
export const SHAKY_BELOW = 0.6;

export interface ScanReading {
  amount: number | null;
  confidence: number | null;
}

export function isClearRead(r: ScanReading): boolean {
  if (r.amount === null || !Number.isFinite(r.amount) || r.amount <= 0) return false;
  return r.confidence === null || r.confidence >= SHAKY_BELOW;
}

/** A photo or PDF chosen in the app, held in memory until it is saved. */
export interface ScanFile {
  base64: string;
  mime?: string;
  uri: string;
  /** The file's own name, for a PDF that has no thumbnail to show. */
  name?: string;
}

export const isPdfFile = (f: Pick<ScanFile, "mime">) => (f.mime ?? "").toLowerCase() === "application/pdf";
