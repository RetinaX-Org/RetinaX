#!/usr/bin/env node
// Prototype for ADR-0016: what does one grant cost with envelope encryption?
//
// A record is encrypted once with a random data key. A grant wraps that data key
// for one grantee: ephemeral X25519, HKDF-SHA256, AES-256-GCM. These are the
// primitives of HPKE (RFC 9180) and give the same sizes, but this is NOT an HPKE
// implementation and must not be used for real records.
//
// Usage: node scripts/key_grant_cost.mjs [record-size-in-MiB]
import {
  createCipheriv,
  createDecipheriv,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import assert from "node:assert/strict";

const SPKI_PREFIX = Buffer.from("302a300506032b656e032100", "hex");
const TAG_LENGTH = 16;

const rawPublicKey = (key) => key.export({ type: "spki", format: "der" }).subarray(-32);
const importPublicKey = (raw) =>
  createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), type: "spki", format: "der" });

function seal(key, nonce, plaintext, aad = "") {
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(aad));
  return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
}

function open(key, nonce, sealed, aad = "") {
  const decipher = createDecipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(aad));
  decipher.setAuthTag(sealed.subarray(-TAG_LENGTH));
  return Buffer.concat([decipher.update(sealed.subarray(0, -TAG_LENGTH)), decipher.final()]);
}

// The key is used once, so the nonce can be derived with it.
function wrapSecrets(shared, encapsulated, recipient, context) {
  const okm = Buffer.from(
    hkdfSync("sha256", shared, Buffer.concat([encapsulated, recipient]), context, 44)
  );
  return [okm.subarray(0, 32), okm.subarray(32)];
}

/** `context` ties the wrapped key to one record, version and grantee. */
function grant(dataKey, recipientKey, context) {
  const recipient = importPublicKey(recipientKey);
  const ephemeral = generateKeyPairSync("x25519");
  const encapsulated = rawPublicKey(ephemeral.publicKey);
  const shared = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: recipient });
  const [key, nonce] = wrapSecrets(shared, encapsulated, recipientKey, context);
  return Buffer.concat([encapsulated, seal(key, nonce, dataKey, context)]);
}

function unwrap(wrapped, { privateKey, publicKey }, context) {
  const encapsulated = wrapped.subarray(0, 32);
  const shared = diffieHellman({ privateKey, publicKey: importPublicKey(encapsulated) });
  const [key, nonce] = wrapSecrets(shared, encapsulated, rawPublicKey(publicKey), context);
  return open(key, nonce, wrapped.subarray(32), context);
}

function encryptRecord(record) {
  const dataKey = randomBytes(32);
  const nonce = randomBytes(12);
  return { dataKey, nonce, sealed: seal(dataKey, nonce, record) };
}

function medianMs(runs, fn) {
  const times = [];
  for (let i = 0; i < runs; i += 1) {
    const start = process.hrtime.bigint();
    fn();
    times.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  return times.sort((a, b) => a - b)[Math.floor(runs / 2)];
}

const sizeMiB = Number(process.argv[2] ?? 5);
assert.ok(sizeMiB > 0 && sizeMiB <= 256, "record size must be between 0 and 256 MiB");
const record = randomBytes(Math.round(sizeMiB * 1024 * 1024));

const clinic = generateKeyPairSync("x25519");
const other = generateKeyPairSync("x25519");
const clinicKey = rawPublicKey(clinic.publicKey);

const v1 = encryptRecord(record);
const wrapped = grant(v1.dataKey, clinicKey, "record-1/v1/clinic");

// The grantee can read the record; nobody else can, and a grant cannot be moved.
assert.deepEqual(open(unwrap(wrapped, clinic, "record-1/v1/clinic"), v1.nonce, v1.sealed), record);
assert.throws(() => unwrap(wrapped, other, "record-1/v1/clinic"));
assert.throws(() => unwrap(wrapped, clinic, "record-2/v1/clinic"));

// Revocation: a new version gets a new key. The old key still opens the old copy.
const v2 = encryptRecord(record);
const keptKey = unwrap(wrapped, clinic, "record-1/v1/clinic");
assert.throws(() => open(keptKey, v2.nonce, v2.sealed));
assert.deepEqual(open(keptKey, v1.nonce, v1.sealed), record);

const encryptMs = medianMs(9, () => encryptRecord(record));
const grantMs = medianMs(500, () => grant(v1.dataKey, clinicKey, "record-1/v1/clinic"));
const unwrapMs = medianMs(500, () => unwrap(wrapped, clinic, "record-1/v1/clinic"));

console.log(`Node ${process.version}, ${process.platform}/${process.arch}, ${sizeMiB} MiB record`);
console.log(`Encrypt the record once:  ${encryptMs.toFixed(2)} ms`);
console.log(`One grant:                ${grantMs.toFixed(3)} ms, ${wrapped.length} bytes`);
console.log(`Grantee unwraps the key:  ${unwrapMs.toFixed(3)} ms`);
for (const remaining of [1, 10, 100]) {
  const total = encryptMs + remaining * grantMs;
  console.log(
    `Revoke one, ${String(remaining).padStart(3)} remain:   ${total.toFixed(2)} ms, ${remaining * wrapped.length} bytes of new grants`
  );
}
