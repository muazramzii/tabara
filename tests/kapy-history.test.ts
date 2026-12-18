// What of the Kapy conversation is kept on the phone, and what is trusted when it comes back.

import test from "node:test";
import assert from "node:assert/strict";
import { MAX_STORED_MESSAGES, chatKey, parseStoredChat, serializeChat } from "../src/lib/kapy-history";
import { HISTORY_CHARS_PER_MESSAGE, HISTORY_MESSAGES_SENT, historyForServer, type ChatMessage } from "../src/lib/kapy-chat";

const RID = "00000000-0000-4000-8000-000000000001";
const proposal = {
  requestId: RID, amount: 12.5, formatted: "RM 12.50", currency: "MYR" as const, type: "expense" as const, category: "food",
  categoryLabel: "Food & Drink", date: "2026-11-22", dateLabel: "22 Nov 2026", note: "Mamak",
};
const greeting: ChatMessage = { role: "model", text: "Hey, I'm Kapy" };
const user = (text: string): ChatMessage => ({ role: "user", text });
const model = (text: string): ChatMessage => ({ role: "model", text });

test("a chat survives being saved and read back", () => {
  const chat = [greeting, user("balance?"), model("RM 2,326.30")];
  const back = parseStoredChat(serializeChat(chat, { turn: 1 }));
  assert.deepEqual(back?.messages, chat);
  assert.deepEqual(back?.context, { turn: 1 });
});

test("only the greeting is not worth keeping", () => {
  assert.equal(serializeChat([greeting], null), null);
});

test("each account has its own key", () => {
  assert.notEqual(chatKey("a"), chatKey("b"));
});

test("attached photos are not stored, and a photo-only bubble is dropped", () => {
  const chat: ChatMessage[] = [greeting, { role: "user", text: "", image: "file:///cache/x.jpg" }, user("hi")];
  const back = parseStoredChat(serializeChat(chat, null));
  assert.deepEqual(back?.messages, [greeting, user("hi")]);
  assert.ok(!JSON.stringify(back).includes("file:///"));
});

test("only the newest messages are kept", () => {
  const chat: ChatMessage[] = [];
  for (let i = 0; i < 80; i++) chat.push(user("q" + i), model("a" + i));
  const back = parseStoredChat(serializeChat(chat, null))!;
  assert.equal(back.messages.length, MAX_STORED_MESSAGES);
  assert.equal(back.messages.at(-1)?.text, "a79");
});

test("a card caught while saving comes back pending, so Confirm can be tapped again", () => {
  const chat: ChatMessage[] = [
    user("lunch 12.50"),
    { role: "model", text: "Record this?", card: { data: proposal, state: "saving" } },
  ];
  const back = parseStoredChat(serializeChat(chat, null))!;
  assert.equal(back.messages[1].card?.state, "pending");
});

test("a saved card keeps what the database stored", () => {
  const savedRow = {
    id: "row-1", amount: 12.5, formatted: "RM 12.50", type: "expense" as const, category: "food",
    categoryLabel: "Food & Drink", note: "Mamak", date: "2026-11-22", dateLabel: "22 Nov 2026",
  };
  const chat: ChatMessage[] = [
    user("lunch"),
    { role: "model", text: "Done", card: { data: proposal, state: "saved", saved: savedRow } },
  ];
  const card = parseStoredChat(serializeChat(chat, null))!.messages[1].card!;
  assert.equal(card.state, "saved");
  assert.deepEqual(card.saved, savedRow);
});

test("a card that fails the server's own checks is dropped when read back", () => {
  const stored = JSON.stringify({
    v: 1,
    messages: [
      { role: "user", text: "lunch" },
      { role: "model", text: "ok", card: { data: { ...proposal, amount: -5 }, state: "pending" } },
      { role: "model", text: "fine" },
    ],
    context: null,
  });
  const back = parseStoredChat(stored)!;
  assert.deepEqual(back.messages.map((m) => m.text), ["lunch", "fine"]);
});

test("a card with an unknown state is dropped", () => {
  const stored = JSON.stringify({
    v: 1,
    messages: [user("x"), { role: "model", text: "ok", card: { data: proposal, state: "approved" } }],
    context: null,
  });
  assert.equal(parseStoredChat(stored)!.messages.length, 1);
});

test("damaged, foreign or empty stores read as no chat", () => {
  assert.equal(parseStoredChat(null), null);
  assert.equal(parseStoredChat(""), null);
  assert.equal(parseStoredChat("not json"), null);
  assert.equal(parseStoredChat("[]"), null);
  assert.equal(parseStoredChat(JSON.stringify({ v: 2, messages: [user("x")] })), null);
  assert.equal(parseStoredChat(JSON.stringify({ v: 1, messages: "x" })), null);
  assert.equal(parseStoredChat(JSON.stringify({ v: 1, messages: [{ role: "robot", text: "x" }] })), null);
  assert.equal(parseStoredChat(JSON.stringify({ v: 1, messages: [model("only the model spoke")] })), null);
});

test("an oversized conversation context is not kept", () => {
  const big = { note: "x".repeat(5000) };
  assert.equal(parseStoredChat(serializeChat([user("hi")], big))!.context, null);
});

test("a very long chat sends the server a bounded request", () => {
  const chat: ChatMessage[] = [];
  for (let i = 0; i < 100; i++) chat.push(user("q".repeat(5000)), model("a".repeat(5000)));
  const sent = historyForServer(chat);
  assert.equal(sent.length, HISTORY_MESSAGES_SENT);
  assert.ok(sent.every((m) => m.text.length <= HISTORY_CHARS_PER_MESSAGE));
  assert.ok(JSON.stringify(sent).length < 64 * 1024);
});
