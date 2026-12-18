// A Google Maps search link for finding places anywhere in Malaysia.
//
// Kapy has no list of shops, prices or opening hours, and must not invent any.
// What it can do honestly is hand the person a search that Google Maps runs
// with real, current places. So the model only says WHAT to look for and,
// optionally, WHERE; this file builds the link. The model never writes a URL:
// whatever it sends ends up percent-encoded inside one fixed address, so a
// planted instruction cannot point the button anywhere else.
//
// With no place named the search is "near me", and Maps uses the phone's own
// position, so the app needs no location permission of its own.
//
// No imports of anything Deno- or Node-specific.

import { sanitizeText } from "../sanitize.ts";

export const MAPS_SEARCH_PREFIX = "https://www.google.com/maps/search/?api=1&query=";
export const MAX_PLACE_WHAT = 60;
export const MAX_PLACE_WHERE = 60;
const MAX_URL_LENGTH = 400;
export const MAPS_LABEL = "Open in Maps";

export interface PlaceLink {
  label: string;
  url: string;
}

// Letters of any language, digits, spaces and a few marks found in place names.
const NOT_ALLOWED = /[^\p{L}\p{N} ,.'&()/-]/gu;

/**
 * Cleans a place phrase from the model. Returns null when too little is left to
 * search for. Control characters, fences and our own delimiters go first (see
 * sanitize.ts); anything outside a plain place-name alphabet then becomes a space.
 */
export function cleanPlaceText(raw: unknown, max: number): string | null {
  const text = sanitizeText(raw, 200);
  if (!text) return null;
  const cleaned = text.replace(NOT_ALLOWED, " ").replace(/ +/g, " ").trim().slice(0, max).trim();
  return cleaned.length >= 2 ? cleaned : null;
}

/** The words searched for, as shown to the model and the person. */
export function placeQuery(what: string, where: string | null): string {
  if (!where) return `${what} near me`;
  // Anchor a named place to Malaysia so "Kuala Terengganu" or "Jalan Ipoh" cannot match abroad.
  return /malaysia/i.test(where) ? `${what} ${where}` : `${what} ${where} Malaysia`;
}

export function buildPlaceLink(what: string, where: string | null): PlaceLink & { searchedFor: string } {
  const searchedFor = placeQuery(what, where);
  return { label: MAPS_LABEL, url: MAPS_SEARCH_PREFIX + encodeURIComponent(searchedFor), searchedFor };
}

// What encodeURIComponent can produce.
const ENCODED_QUERY = /^[A-Za-z0-9%._~!*'()-]+$/;

/** True only for a link this file could have built. */
export function isMapsSearchUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > MAX_URL_LENGTH || !url.startsWith(MAPS_SEARCH_PREFIX)) return false;
  return ENCODED_QUERY.test(url.slice(MAPS_SEARCH_PREFIX.length));
}
