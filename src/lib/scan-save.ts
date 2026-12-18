import type { ReceiptResult } from "./ai";
import { addTransaction } from "./db";
import { cat, fmt, fmtDate, isThisMonth, monthLabel } from "./format";
import { uploadReceipt } from "./receipts";
import { isPdfFile, type ScanFile } from "./scan-rules";

// Saving a clear scan, shared by the Add screen and the Kapy chat so both file
// a receipt or a payslip the same way: the entry first with its file attached as
// proof, and a plain description of what was stored.

export interface SavedScan {
  id: string;
  type: "expense" | "income";
  amount: number;
  /** "Receipt saved" or "Income saved". */
  title: string;
  /** What was stored, one fact per line. */
  lines: string[];
  photoSaved: boolean;
}

/** Files `r` (which must have an amount) as a transaction, with `file` attached when it uploads. */
export async function saveScan(uid: string, file: ScanFile, r: ReceiptResult): Promise<SavedScan> {
  if (!r.amount || r.amount <= 0) throw new Error("There is no amount to save.");
  const income = r.type === "income";
  const when = r.date ?? new Date();
  const category = r.category || (income ? "income_other" : "other");

  // The file is proof, not the point: if it will not upload the entry is still
  // saved, and the person is told the file is missing.
  let receiptPath: string | undefined;
  let photoSaved = true;
  try {
    receiptPath = await uploadReceipt(uid, file.base64, file.mime);
  } catch {
    photoSaved = false;
  }

  const { id } = await addTransaction(uid, {
    amount: r.amount,
    type: r.type,
    category,
    note: r.merchant ?? "",
    date: when,
    receiptPath,
  });

  const pdf = isPdfFile(file);
  const noun = pdf ? "PDF" : income ? "photo" : "receipt photo";
  const lines = [
    `${fmt(r.amount)} · ${cat(category)?.label ?? category}${r.merchant ? ` · ${r.merchant}` : ""}`,
    `Dated ${fmtDate(when)}.`,
  ];
  if (!r.date) lines.push("The date could not be read, so it has been filed as today.");
  else if (!isThisMonth(when)) {
    // An older document is the case most likely to confuse: it counts toward the
    // balance but not this month's figures. Say so up front.
    lines.push(
      `This is dated ${monthLabel(when)}, so it will not change your ${monthLabel(new Date())} ${
        income ? "income" : "spending"
      }. It still counts toward your balance.`
    );
  }
  if (r.handwritten) {
    // Handwriting is the likeliest thing to be misread (a 1 for a 7), and this
    // was saved without a second look, so ask for one.
    lines.push("This was read from handwriting, so please check the amount. Use Undo if it is wrong.");
  }
  lines.push(
    photoSaved
      ? `The ${noun} has been attached and can be opened from History.`
      : `The ${noun} could not be attached.`
  );

  return { id, type: r.type, amount: r.amount, title: income ? "Income saved" : "Receipt saved", lines, photoSaved };
}
