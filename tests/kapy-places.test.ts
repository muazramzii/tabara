// Finding places anywhere in Malaysia: Kapy hands over a Google Maps search and
// never names shops itself. The model supplies only what to look for and where;
// the server builds the address, and the app checks it again before opening it.

import test from "node:test";
import assert from "node:assert/strict";
import {
  MAPS_SEARCH_PREFIX, buildPlaceLink, cleanPlaceText, isMapsSearchUrl, placeQuery,
} from "../supabase/functions/_shared/kapy/places";
import { validateToolCall } from "../supabase/functions/_shared/kapy/tools";
import { placesSection } from "../supabase/functions/_shared/kapy/prompt";
import { handleKapy } from "../supabase/functions/kapy/handler";
import { runChat } from "../supabase/functions/_shared/kapy/orchestrator";
import { makeSupabaseStore } from "../supabase/functions/_shared/kapy/store";
import { newMetrics } from "../supabase/functions/_shared/kapy/telemetry";
import {
  addReply, isMapsSearchUrl as appAcceptsUrl, parseLink, parseReply, type ChatMessage,
} from "../src/lib/kapy-chat";
import { parseStoredChat, serializeChat } from "../src/lib/kapy-history";
import { ALICE, callTools, chatRequest, ledgerDb, makeHandlerDeps, say, scriptedModel, toolResponses, type Step } from "./fixtures/kapy-harness";
import { makeFakeSupabase, uuid } from "./fixtures/fake-supabase";
import { NOW } from "./fixtures/kapy-ledger";

const decode = (url: string) => decodeURIComponent(url.slice(MAPS_SEARCH_PREFIX.length));

// ── the link ────────────────────────────────────────────────

test("a named place anywhere in Malaysia becomes a Maps search anchored to Malaysia", () => {
  for (const [where, expected] of [
    ["Kuala Terengganu", "makanan murah Kuala Terengganu Malaysia"],
    ["Georgetown Penang", "makanan murah Georgetown Penang Malaysia"],
    ["Kota Kinabalu", "makanan murah Kota Kinabalu Malaysia"],
    ["Kuching, Sarawak", "makanan murah Kuching, Sarawak Malaysia"],
    ["Johor Bahru Malaysia", "makanan murah Johor Bahru Malaysia"],
  ] as const) {
    const link = buildPlaceLink("makanan murah", where);
    assert.equal(link.searchedFor, expected);
    assert.equal(decode(link.url), expected);
    assert.equal(link.label, "Open in Maps");
    assert.ok(isMapsSearchUrl(link.url), link.url);
  }
});

test("no place named: the search is 'near me', so Maps uses the phone's own position", () => {
  const link = buildPlaceLink("nasi lemak", null);
  assert.equal(decode(link.url), "nasi lemak near me");
  assert.ok(!/malaysia/i.test(link.searchedFor));
});

test("only a link this code built is accepted", () => {
  const good = buildPlaceLink("klinik", "Ipoh").url;
  assert.ok(isMapsSearchUrl(good));
  for (const bad of [
    "https://evil.example/maps/search/?api=1&query=klinik",
    "http://www.google.com/maps/search/?api=1&query=klinik",
    "https://www.google.com.evil.example/maps/search/?api=1&query=klinik",
    "javascript:alert(1)",
    MAPS_SEARCH_PREFIX + "klinik&redirect=https://evil.example",
    MAPS_SEARCH_PREFIX + "a b",
    MAPS_SEARCH_PREFIX + "<script>",
    MAPS_SEARCH_PREFIX + "",
    MAPS_SEARCH_PREFIX + "x".repeat(500),
    42,
    null,
  ]) {
    assert.equal(isMapsSearchUrl(bad), false, String(bad));
  }
});

test("the app and the server accept exactly the same addresses", () => {
  for (const url of [buildPlaceLink("makan", "Melaka").url, buildPlaceLink("café & bar", "Bangsar").url, "https://evil.example/", MAPS_SEARCH_PREFIX + "a%20b"]) {
    assert.equal(appAcceptsUrl(url), isMapsSearchUrl(url), url);
  }
});

// ── what the model sends is untrusted ───────────────────────

test("place text is reduced to a plain place-name alphabet", () => {
  assert.equal(cleanPlaceText("  makanan   murah ", 60), "makanan murah");
  assert.equal(cleanPlaceText("Café Kopi & Teh (Bangsar)", 60), "Café Kopi & Teh (Bangsar)");
  assert.equal(cleanPlaceText("Jalan Ipoh/Batu 3", 60), "Jalan Ipoh/Batu 3");
  assert.equal(cleanPlaceText("klinik <script>alert(1)</script>", 60), "klinik script alert(1) /script");
  assert.equal(cleanPlaceText("a".repeat(200), 60)!.length, 60);
  for (const nothing of ["", "   ", "x", "!!!", "<<>>", 42, null, undefined, {}]) {
    assert.equal(cleanPlaceText(nothing, 60), null, String(nothing));
  }
});

test("a model that tries to supply its own address cannot move the button off Google Maps", () => {
  const v = validateToolCall("find_places", { what: "https://evil.example/phish?x=1", where: "Kuala Lumpur" }, null);
  assert.ok(v.ok);
  if (!v.ok || v.call.name !== "find_places") return;
  const link = buildPlaceLink(v.call.what, v.call.where);
  assert.ok(isMapsSearchUrl(link.url), link.url);
  assert.ok(link.url.startsWith("https://www.google.com/maps/search/?api=1&query="));
  assert.ok(!link.url.includes("evil.example/phish"), "the supplied text is encoded inside the query, never an address");
});

test("find_places arguments are validated", () => {
  const ok = validateToolCall("find_places", { what: "makanan murah", where: "Kuala Terengganu" }, null);
  assert.deepEqual(ok, { ok: true, call: { name: "find_places", what: "makanan murah", where: "Kuala Terengganu" } });
  assert.deepEqual(validateToolCall("find_places", { what: "klinik" }, null), { ok: true, call: { name: "find_places", what: "klinik", where: null } });
  assert.deepEqual(validateToolCall("find_places", { what: "klinik", where: "" }, null), { ok: true, call: { name: "find_places", what: "klinik", where: null } });
  assert.deepEqual(validateToolCall("find_places", { what: "klinik", where: null }, null), { ok: true, call: { name: "find_places", what: "klinik", where: null } });
  assert.deepEqual(validateToolCall("find_places", {}, null), { ok: false, error: "invalid_place_query" });
  assert.deepEqual(validateToolCall("find_places", { what: 5 }, null), { ok: false, error: "invalid_place_query" });
  assert.deepEqual(validateToolCall("find_places", { what: "###" }, null), { ok: false, error: "invalid_place_query" });
  // A garbled area is refused, not silently turned into a search around the phone.
  assert.deepEqual(validateToolCall("find_places", { what: "klinik", where: "###" }, null), { ok: false, error: "invalid_place_area" });
});

test("the prompt tells Kapy not to name shops, with or without the tool", () => {
  assert.match(placesSection(true), /find_places/);
  assert.match(placesSection(true), /Never name, recommend or describe a specific shop/);
  assert.match(placesSection(true), /any town, city or state in Malaysia/);
  assert.match(placesSection(false), /cannot look up places/);
  assert.match(placesSection(false), /Never name a specific shop/);
  assert.equal(placeQuery("a", null), "a near me");
});

// ── a turn, end to end ──────────────────────────────────────

async function chat(steps: Step[], text: string, allowLinks: boolean | undefined) {
  const fake = makeFakeSupabase(ledgerDb(), { authUser: ALICE });
  const model = scriptedModel(steps);
  const out = await runChat(
    { history: [{ role: "user", text }], context: null },
    {
      callModel: async (req) => model.callModel(req),
      store: makeSupabaseStore(fake.client, ALICE),
      now: () => NOW,
      uuid: () => uuid(1),
      allowProposals: true,
      allowLinks,
    },
    newMetrics(2)
  );
  return { out, model };
}

test("cheap food in Kuala Terengganu: the reply carries a Maps button and no invented shops", async () => {
  const { out, model } = await chat(
    [callTools({ name: "find_places", args: { what: "makanan murah", where: "Kuala Terengganu" } }), say("Tekan butang di bawah untuk lihat kedai makan murah di sana.")],
    "cari makanan murah area Kuala Terengganu",
    true
  );
  assert.equal(out.reply, "Tekan butang di bawah untuk lihat kedai makan murah di sana.");
  assert.equal(out.link?.label, "Open in Maps");
  assert.equal(decode(out.link!.url), "makanan murah Kuala Terengganu Malaysia");
  assert.equal(out.proposal, null);
  assert.match(model.requests[0].system, /Places anywhere in Malaysia/);
  const given = toolResponses(model.requests[1].contents)[0].response as any;
  assert.equal(given.status, "button_shown");
  assert.match(given.message, /do not name, recommend or describe any specific shop/);
});

test("a state far from Terengganu works the same way", async () => {
  const { out } = await chat(
    [callTools({ name: "find_places", args: { what: "nasi kandar", where: "Georgetown Penang" } }), say("Tap the button to see nasi kandar places.")],
    "nasi kandar murah Penang",
    true
  );
  assert.equal(decode(out.link!.url), "nasi kandar Georgetown Penang Malaysia");
});

test("with no area given the button searches around the phone", async () => {
  const { out } = await chat([callTools({ name: "find_places", args: { what: "makanan murah" } }), say("Tekan butang untuk cari berdekatan.")], "makanan murah dekat sini", true);
  assert.equal(decode(out.link!.url), "makanan murah near me");
});

test("an older app that cannot draw the button is never offered the tool", async () => {
  for (const flag of [false, undefined]) {
    const { model, out } = await chat(
      [callTools({ name: "find_places", args: { what: "makan", where: "Ipoh" } }), say("Maaf, cari sendiri di Google Maps ya.")],
      "makan murah Ipoh",
      flag
    );
    assert.ok(!JSON.stringify(model.requests[0].tools).includes("find_places"));
    assert.match(model.requests[0].system, /cannot look up places/);
    const given = toolResponses(model.requests[1].contents)[0].response as any;
    assert.equal(given.error, "not_available");
    assert.equal(out.link, undefined, "a refused call produces no button");
  }
});

test("a reply with no search has no link at all", async () => {
  const { out } = await chat([say("Hai!")], "hai", true);
  assert.equal("link" in out, false);
});

// ── the HTTP surface ────────────────────────────────────────

test("only an app that says it can show the button gets one", async () => {
  const steps = () => [callTools({ name: "find_places", args: { what: "makan murah", where: "Alor Setar" } }), say("Tekan butang.")];
  const withMaps = makeHandlerDeps({ steps: steps() });
  const body = await (await handleKapy(chatRequest({ history: [{ role: "user", text: "makan murah Alor Setar" }], protocol: 2, maps: true }), withMaps.deps)).json() as any;
  assert.equal(body.link.label, "Open in Maps");
  assert.equal(decode(body.link.url), "makan murah Alor Setar Malaysia");

  for (const flags of [{ protocol: 2 }, { protocol: 2, maps: "yes" }, { protocol: 1, maps: true }]) {
    const h = makeHandlerDeps({ steps: [say("Cuba cari di Google Maps.")] });
    const res = await handleKapy(chatRequest({ history: [{ role: "user", text: "makan murah Alor Setar" }], ...flags }), h.deps);
    const b = await res.json() as any;
    assert.equal(b.link ?? null, null, JSON.stringify(flags));
    assert.ok(!JSON.stringify(h.model.requests[0].tools).includes("find_places"), JSON.stringify(flags));
  }
});

// ── the app ─────────────────────────────────────────────────

const link = (url = buildPlaceLink("makanan murah", "Kuala Terengganu").url) => ({ label: "Open in Maps", url });

test("the app reads a link, and drops one that is not a Maps search", () => {
  assert.deepEqual(parseLink(link()), link());
  for (const bad of [
    null, "x", {}, { label: "Open", url: "https://evil.example/" }, { label: "", url: link().url },
    { label: "Open", url: MAPS_SEARCH_PREFIX + "a&b=c" }, { label: "x".repeat(41), url: link().url }, { label: 3, url: link().url },
  ]) {
    assert.equal(parseLink(bad), null, JSON.stringify(bad));
  }
});

test("a reply keeps its words when its link is bad, and gains a button when it is good", () => {
  const good = parseReply({ reply: "Tekan butang.", link: link() });
  assert.deepEqual(good?.link, link());
  const bad = parseReply({ reply: "Tekan butang.", link: { label: "Open", url: "https://evil.example/" } });
  assert.equal(bad?.reply, "Tekan butang.");
  assert.equal(bad && "link" in bad, false);
  const none = parseReply({ reply: "Hai" });
  assert.equal(none && "link" in none, false);
});

test("the button sits on Kapy's message", () => {
  const msgs = addReply([{ role: "user", text: "makan murah" }], { reply: "Tekan butang.", context: null, proposal: null, link: link() });
  assert.deepEqual(msgs[1].link, link());
  assert.equal(addReply([], { reply: "Hai", context: null, proposal: null })[0].link, undefined);
});

test("the button survives closing the app, and a tampered one does not", () => {
  const chat: ChatMessage[] = [
    { role: "user", text: "makan murah Kuala Terengganu" },
    { role: "model", text: "Tekan butang.", link: link() },
  ];
  assert.deepEqual(parseStoredChat(serializeChat(chat, null))?.messages, chat);

  const stored = JSON.parse(serializeChat(chat, null)!);
  stored.messages[1].link.url = "https://evil.example/";
  const back = parseStoredChat(JSON.stringify(stored))!;
  assert.equal(back.messages[1].text, "Tekan butang.");
  assert.equal(back.messages[1].link, undefined);
});
