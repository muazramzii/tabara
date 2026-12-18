// Checks that a profile rename was really asked for by the person.
//
// Renaming is the one profile change Kapy can make, and it happens straight
// away, with no confirmation card. So the safeguard has to be in the server, not
// in the model's good manners: the model only proposes a name, and the name is
// used only if the person's OWN words contain both a request to rename and that
// name. Text that arrived inside an untrusted block (a scanned receipt, a note)
// is ignored, so a receipt printed with "change my name to X" does nothing.
//
// No imports of anything Deno- or Node-specific.

// "tukar nama saya jadi Muaz", "change my name to Alex", "panggil aku Aisyah", "nama aku Ali".
// A rename word on its own is not enough: the name must be in the message too.
const RENAME_WORD = /\b(tukar|tukarkan|ubah|ubahkan|ganti|gantikan|change|rename|update|set|panggil|call me|nama|name)\b/i;

/**
 * The person's own words: everything outside our <<LABEL>> ... <</LABEL>> blocks.
 * An opener with no closer drops the rest of the text, which is the cautious way
 * to read a block that was cut short.
 */
export function ownWords(text: string): string {
  return text
    .replace(/<<([A-Za-z_]+)>>[\s\S]*?<<\/\1>>/g, " ")
    .replace(/<<[A-Za-z_]+>>[\s\S]*$/, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True when the latest message names `name` and the last two messages ask for a
 * rename. Two messages, so "tukar nama saya" followed by "Muaz" works; the name
 * itself must be in the latest one, so an old message cannot supply it.
 */
export function renameRequested(recentUserTexts: string[], name: string): boolean {
  const recent = recentUserTexts.slice(-2).map(ownWords);
  const latest = (recent[recent.length - 1] ?? "").toLowerCase();
  if (!latest || !name.trim()) return false;
  const wanted = name.trim().replace(/\s+/g, " ").toLowerCase();
  if (!latest.includes(wanted)) return false;
  return recent.some((t) => RENAME_WORD.test(t));
}
