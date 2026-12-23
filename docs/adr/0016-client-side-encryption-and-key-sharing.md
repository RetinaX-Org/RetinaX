# ADR-0016: Client-side encryption and key sharing for health records

- **Status**: Proposed
- **Date**: 2026-12-22
- **Issue**: #665

## Context

Everything a contract stores or receives is public. RetinaX keeps records off chain and puts a reference on chain, but it has no agreed answer to two questions: which keys exist, and how does a grant hand one over?

What the code does today:

- `vision_records` encrypts `data_hash` before storing it, with a master key that `set_encryption_key` writes to the contract's own storage. The key is in the transaction and in the ledger entry, so this layer does not keep `data_hash` confidential from someone who reads the ledger.
- `key_manager` stores key material on chain as well, and derives record keys from it (see [Key Manager Architecture](../key-manager-architecture.md)). The same limit applies.
- `grant_access`, `grant_consent` and `grant_record_access` decide who the contract answers. They do not give the grantee a key.

A usable model therefore has to keep every secret key off chain.

## Options

| | Envelope encryption per grantee | Proxy re-encryption (PRE) | Threshold scheme |
| --- | --- | --- | --- |
| How it works | Each record has a random data key. A grant encrypts that key to the grantee's public key. | The patient gives a proxy a re-encryption key. The proxy turns the patient's ciphertext into one the grantee can open. | The key is split between N nodes. Any t of them release it if the on-chain policy allows. |
| New trusted party | None | A proxy, or t of N proxies | t of N nodes |
| Patient online for a new grant | Yes, or a device or guardian acting for them | Once per grantee, not per record | No, after setup |
| Work per grant | One small ciphertext per record and grantee | One re-encryption key, then proxy work for every read | One policy entry, then node work for every read |
| Maturity | Standard: HPKE, [RFC 9180](https://www.rfc-editor.org/rfc/rfc9180.html) | [Umbral](https://github.com/nucypher/umbral-doc) is a published threshold PRE, but its repository is archived | Needs a node network that RetinaX does not have |
| Main weakness | Grants grow with records × grantees | Proxies are semi-trusted: enough of them working with a grantee can ignore a revocation | t colluding nodes can read everything |

## Revocation: what can a former grantee still read?

No option can take back what a grantee has already decrypted. They differ in what happens next:

| | Already opened | Not opened yet, same key | New versions and records |
| --- | --- | --- | --- |
| Envelope | Still readable | Readable if they kept the wrapped key and can get the ciphertext | Not readable once the data key is replaced |
| PRE | Still readable | Not readable if enough proxies delete their fragments, which nobody can verify | Not readable under the same condition |
| Threshold | Still readable | Not readable if fewer than t nodes ignore the policy | Not readable under the same condition |

So revocation needs two controls: the storage service must refuse the ciphertext, and the next version must use a new data key.

## Decision

Use **envelope encryption per grantee, with HPKE to wrap the data key**.

1. **Keys, all off chain.** Every patient and provider has an X25519 encryption key pair, separate from the Stellar signing key. Every version of a record has its own random 256-bit data key.
2. **Record.** The client encrypts it with an AEAD (AES-256-GCM or ChaCha20-Poly1305) and stores the ciphertext off chain.
3. **On chain.** Only a commitment to the record and the existing access grant. No data keys, wrapped keys or master keys. [ADR-0017](0017-right-to-erasure.md) explains why a plain hash is not enough.
4. **Grant.** The patient's client wraps the data key with HPKE for the grantee and stores the result next to the ciphertext, off chain. The HPKE `info` names the record, version and grantee, so a wrapped key cannot be reused elsewhere. The client then calls the existing grant function.
5. **Read.** The storage service checks the grant on chain before it returns the ciphertext and the wrapped key.
6. **Revoke.** The client calls the existing revoke function. The storage service then refuses the grantee and deletes their wrapped key. The next version gets a new data key, wrapped for the remaining grantees. Re-encrypt the current version too when the former grantee is not trusted to have left it alone.
7. **Recovery.** The patient can wrap the data key for a guardian or a recovery key. Without one, a lost key means lost records.

### Rationale

- It adds no party that can read records, and needs no network to operate.
- HPKE is a published standard with several implementations, and HPKE and AEAD libraries exist for browsers and servers.
- Its weak point, growth with records × grantees, is small in practice (see below), and patients share with few parties.
- PRE and threshold schemes replace that small cost with nodes that must be run, paid and trusted. Reconsider them if patients need to share many future records without being online.

## Measured cost per grant

`scripts/key_grant_cost.mjs` is a small prototype with the same primitives as HPKE's X25519, HKDF-SHA256 and AES-256-GCM suite. It checks that the grantee can read the record, that others cannot, that a grant cannot be moved to another record, and that a former grantee cannot read a version with a new key. It is not an HPKE implementation and must not be used for real records.

Median times from one run on a laptop (Node 26, Windows, x64, other work running) with a 5 MiB record:

| Step | Time | New off-chain data |
| ---- | ---- | ------------------ |
| Encrypt the record, once per version | 27.3 ms | Record size + 28 bytes |
| **One grant** | **0.59 ms** | **80 bytes** |
| Grantee unwraps the data key | 0.37 ms | None |
| Revoke one grantee, 10 remain | 33.2 ms | The new ciphertext + 800 bytes |
| Revoke one grantee, 100 remain | 86.1 ms | The new ciphertext + 8,000 bytes |

A grant is 80 bytes: a 32-byte encapsulated key, the 32-byte data key and a 16-byte tag. Its cost does not depend on the size of the record. Revocation is dominated by encrypting the record again.

On chain, the model adds nothing to a grant, because the wrapped key stays off chain and the contract call is the one RetinaX makes today. The fee of that call was not measured here.

## Consequences

- The storage service sees ciphertext and who may read it, but not the contents. It becomes part of revocation, so its access log matters.
- HPKE does not protect old wrapped keys if the grantee's private key leaks later ([RFC 9180, section 9.7.4](https://www.rfc-editor.org/rfc/rfc9180.html#section-9.7.4)). Deleting wrapped keys on revocation and expiry limits this.
- X25519 is not safe against a future quantum computer. Records are kept for decades, so the format needs an algorithm identifier and a path to a hybrid scheme.
- `set_encryption_key` and the on-chain encryption of `data_hash` should not be presented as confidentiality, and can be retired once clients follow this model.

## Follow-up work

1. A client library with a reviewed HPKE implementation and test vectors.
2. A place to publish and rotate encryption public keys, for example the `identity` contract.
3. A storage service that enforces grants, with deletion of wrapped keys.
4. A decision on recovery keys, together with guardians.

## Sources

- [RFC 9180: Hybrid Public Key Encryption](https://www.rfc-editor.org/rfc/rfc9180.html)
- [Umbral: A Threshold Proxy Re-Encryption Scheme](https://github.com/nucypher/umbral-doc)
- [Stellar: State archival](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival)
