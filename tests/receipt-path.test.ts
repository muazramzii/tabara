// Where receipt photos are filed and how they are turned into bytes. A wrong
// path would either be refused by the database check or, worse, land outside
// the owner's folder, so the rules are pinned down here.

import test from "node:test";
import assert from "node:assert/strict";
import {
  base64ByteLength,
  base64ToBytes,
  isPdfPath,
  isReceiptPath,
  newReceiptPath,
  receiptTypeFor,
} from "../src/lib/receipt-path";

const UID = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const OTHER = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

test("png and webp keep their type; everything else is stored as jpeg", () => {
  assert.deepEqual(receiptTypeFor("image/png"), { ext: "png", contentType: "image/png" });
  assert.deepEqual(receiptTypeFor("IMAGE/WEBP"), { ext: "webp", contentType: "image/webp" });
  for (const m of ["image/jpeg", "image/heic", "", null, undefined]) {
    assert.deepEqual(receiptTypeFor(m), { ext: "jpg", contentType: "image/jpeg" });
  }
});

test("a new path starts with the owner's folder and passes its own check", () => {
  const path = newReceiptPath(UID, "jpg");
  assert.ok(path.startsWith(`${UID}/`));
  assert.ok(isReceiptPath(path, UID));
});

test("two paths for the same user differ", () => {
  assert.notEqual(newReceiptPath(UID, "png"), newReceiptPath(UID, "png"));
});

test("a path in somebody else's folder is refused", () => {
  const path = newReceiptPath(OTHER, "jpg");
  assert.equal(isReceiptPath(path, UID), false);
  assert.equal(isReceiptPath(path), true);
});

test("a PDF stays a PDF and is recognised by its path", () => {
  assert.deepEqual(receiptTypeFor("application/pdf"), { ext: "pdf", contentType: "application/pdf" });
  const path = newReceiptPath(UID, "pdf");
  assert.match(path, /\.pdf$/);
  assert.equal(isReceiptPath(path, UID), true);
  assert.equal(isPdfPath(path), true);
  assert.equal(isPdfPath(newReceiptPath(UID, "jpg")), false);
  assert.equal(isPdfPath(null), false);
  assert.equal(isPdfPath("not a path.pdf"), false);
});

test("malformed paths are refused", () => {
  for (const bad of [
    "",
    null,
    42,
    `${UID}/short.jpg`,
    `${UID}/abcdefgh12345678.gif`,
    `${UID}/../${OTHER}/abcdefgh12345678.jpg`,
    `${UID}/sub/abcdefgh12345678.jpg`,
    `not-a-uuid/abcdefgh12345678.jpg`,
  ]) {
    assert.equal(isReceiptPath(bad), false, String(bad));
  }
});

test("base64 decodes to the original bytes, with and without padding", () => {
  const cases: [string, number[]][] = [
    ["", []],
    ["QQ==", [65]],
    ["QUI=", [65, 66]],
    ["QUJD", [65, 66, 67]],
    ["/+8=", [255, 239]],
  ];
  for (const [b64, bytes] of cases) {
    assert.deepEqual([...base64ToBytes(b64)], bytes, b64);
    assert.equal(base64ByteLength(b64), bytes.length, `length of ${b64}`);
  }
  assert.deepEqual([...base64ToBytes("QUJD\nQUJD")], [65, 66, 67, 65, 66, 67]);
});

test("base64 with other characters throws instead of producing junk", () => {
  assert.throws(() => base64ToBytes("QU!D"));
});

test("base64 round-trips random data", () => {
  const data = Uint8Array.from({ length: 1000 }, (_, i) => (i * 37 + 11) % 256);
  const b64 = Buffer.from(data).toString("base64");
  assert.deepEqual([...base64ToBytes(b64)], [...data]);
  assert.equal(base64ByteLength(b64), data.length);
});
