// Turning the Kapy conversation into text for the phone's storage, and back.
// Free of React Native so it can be tested.
//
// What is kept: the words, and the confirmation cards with where each one got
// to. What is not: attached photos (their temporary files may be gone by the
// next launch) and anything that does not pass the same checks a server reply
// does, so a damaged or edited store can never put an unchecked card on screen.
//
// A card caught mid-save comes back as pending. Saving is safe to repeat: the
// server answers "already recorded" for a proposal it has stored, so the person
// can tap Confirm again without a double entry.

import {
  parseLink,
  parseProposal,
  parseSaved,
  type CardState,
  type ChatMessage,
  type ProposalCard,
} from "./kapy-chat";

export const MAX_STORED_MESSAGES = 50;
const MAX_TEXT = 4000;
const MAX_CONTEXT_CHARS = 2000;
const VERSION = 1;

const CARD_STATES: CardState[] = ["pending", "saving", "saved", "already_saved", "failed", "cancelled", "replaced"];

/** One conversation per account, so a second account on the phone never sees the first one's chat. */
export const chatKey = (userId: string) => `tabara.kapy.chat.v${VERSION}.${userId}`;

export interface StoredChat {
  messages: ChatMessage[];
  context: Record<string, unknown> | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function cleanCard(card: ProposalCard): ProposalCard {
  const out: ProposalCard = { data: card.data, state: card.state === "saving" ? "pending" : card.state };
  if (card.saved) out.saved = card.saved;
  if (card.error && card.state !== "saving") out.error = card.error.slice(0, 200);
  return out;
}

/**
 * The text to store, or null when there is nothing worth keeping (the opening
 * greeting alone), so that clearing the chat leaves nothing behind.
 */
export function serializeChat(messages: ChatMessage[], context: Record<string, unknown> | null): string | null {
  const kept: ChatMessage[] = [];
  for (const m of messages) {
    const text = m.text.slice(0, MAX_TEXT);
    if (!text.trim() && !m.card) continue; // a photo-only bubble has nothing to keep
    const item: ChatMessage = { role: m.role, text };
    if (m.card) item.card = cleanCard(m.card);
    if (m.link) item.link = m.link;
    kept.push(item);
  }
  if (!kept.some((m) => m.role === "user")) return null;

  let ctx: Record<string, unknown> | null = null;
  if (context) {
    const json = JSON.stringify(context);
    if (json.length <= MAX_CONTEXT_CHARS) ctx = context;
  }
  return JSON.stringify({ v: VERSION, messages: kept.slice(-MAX_STORED_MESSAGES), context: ctx });
}

function readCard(raw: unknown): ProposalCard | null {
  if (!isObj(raw)) return null;
  const data = parseProposal(raw.data);
  if (!data) return null;
  const state = CARD_STATES.find((s) => s === raw.state);
  if (!state) return null;
  const card: ProposalCard = { data, state: state === "saving" ? "pending" : state };
  if (raw.saved !== undefined) {
    const saved = parseSaved(raw.saved);
    if (saved) card.saved = saved;
  }
  if (typeof raw.error === "string" && state !== "saving") card.error = raw.error.slice(0, 200);
  return card;
}

/** The stored conversation, or null if there is none or it cannot be trusted. */
export function parseStoredChat(raw: string | null): StoredChat | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(parsed) || parsed.v !== VERSION || !Array.isArray(parsed.messages)) return null;

  const messages: ChatMessage[] = [];
  for (const m of parsed.messages.slice(-MAX_STORED_MESSAGES)) {
    if (!isObj(m) || (m.role !== "user" && m.role !== "model") || typeof m.text !== "string") continue;
    const item: ChatMessage = { role: m.role, text: m.text.slice(0, MAX_TEXT) };
    if (m.card !== undefined) {
      const card = readCard(m.card);
      if (!card) continue; // a card that fails its checks is dropped, not shown
      item.card = card;
    }
    // A link that fails its checks is dropped; the words of the reply stay.
    const link = m.link === undefined ? null : parseLink(m.link);
    if (link) item.link = link;
    if (!item.text.trim() && !item.card) continue;
    messages.push(item);
  }
  if (!messages.some((m) => m.role === "user")) return null;

  const context = isObj(parsed.context) && JSON.stringify(parsed.context).length <= MAX_CONTEXT_CHARS ? parsed.context : null;
  return { messages, context };
}
