# ADR-0017: Right to erasure on an immutable ledger

- **Status**: Proposed
- **Date**: 2026-12-22
- **Issue**: #666

This is an engineering proposal, not legal advice. The [open legal questions](#open-legal-questions) need a lawyer or data protection officer.

## Context

Article 17 of the GDPR gives people a right to erasure. A ledger keeps its history. The `compliance` contract has GDPR helpers, but nothing says what "erased" means in RetinaX.

### What the authorities say

The European Data Protection Board adopted the final version of its [Guidelines 02/2025 on blockchain](https://www.edpb.europa.eu/system/files/2026-07/edpb_guidelines_202502_blockchain_v2_en.pdf) on 7 July 2026. The points that matter here:

- Technical impossibility does not justify non-compliance (paragraph 50).
- Encrypted personal data is still personal data, and encryption ages while the ledger remains (51). Keyed or salted hashes are personal data too, and unsalted, unkeyed hashes are generally not enough on a public chain (52).
- With a perfectly hiding commitment, deleting the original data and its witness leaves a value that reveals nothing (53).
- The lifetime of the blockchain is not by default an acceptable retention period (78). This covers account identifiers as well (80).
- Erasure must be possible by design: on request, what remains on chain must be effectively anonymous, which requires erasing the off-chain data that could identify the person (102, 103).
- Recording personal data on chain in clear, encrypted or hashed form is not advisable (104).

France's [CNIL](https://cnil.fr/en/blockchain-and-gdpr-solutions-responsible-use-blockchain-context-personal-data) said in 2018 that destroying keys or witnesses moves closer to the effect of erasure, but is not strictly erasure and needs further assessment.

### What RetinaX writes on chain

| Data | Form | After a delete call |
| --- | --- | --- |
| `User.name` | Clear text | No function removes it |
| Emergency contact: name, relationship, phone, email | Clear text | Can be overwritten; the old value stays in history |
| Date of birth, gender, blood type, insurance | Hash made by the caller; the contract cannot tell whether it is salted | No function removes the profile |
| Record reference (`data_hash`) | Encrypted with a key that is itself on chain | Removed from state by `purge_expired_record`, only after its retention period |
| Consents, grants, audit entries, events | Clear text with account addresses | Some state entries can be removed; events and audit entries stay |

Removing an entry changes the current state only. The transactions that wrote it stay in the network's [history archives](https://developers.stellar.org/docs/validators/admin-guide/publishing-history-archives).

Gender and blood type have so few possible values that an unsalted hash can be reversed by trying them all. Dates of birth are little better.

## Options

| Option | What is left on chain | Assessment |
| --- | --- | --- |
| **Crypto-shredding**: encrypted data on chain, destroy the key | Ciphertext, for ever | Fails if any copy of the key survives or the cipher is broken later. The EDPB advises against it. |
| **Off-chain storage** with a commitment on chain | A random-looking value | Data can really be deleted. Needs a deletion process that reaches every copy. |
| **Archival**: let the entry's TTL run out | Everything | Not erasure. Stellar archives persistent entries, and they [can be restored](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival). Temporary entries are deleted from state, but the transactions remain in history. |

## Decision

1. **Personal data stays off chain.** New contract fields must not hold personal data in clear, encrypted or hashed form.
2. **On chain, use a hiding commitment.** For a record, commit to its content with a fresh random 256-bit value (the witness) that is stored off chain with the record. An HMAC-SHA-256 or salted SHA-256 commitment hides computationally. A Pedersen commitment hides perfectly, which is the property paragraph 53 describes. Start with the salted hash, because every client can compute it, and let the legal review decide whether it is enough.
3. **"Erased" in RetinaX means all of these are done:**
   - the off-chain record and its backups are deleted;
   - data keys, wrapped keys and commitment witnesses are destroyed (keys as in [ADR-0016](0016-client-side-encryption-and-key-sharing.md));
   - removable contract entries are removed;
   - the off-chain link between the person and their account address is deleted;
   - everyone who received the data is told, as Article 19 requires;
   - the request and its result are logged without repeating the erased data.
4. **Crypto-shredding is a second layer** for off-chain backups that cannot be edited. It does not justify putting ciphertext on chain.
5. **Archival is never reported as erasure.**
6. **Retention comes first.** A clinic may have to keep a record by law. The request is then recorded, access is restricted, and erasure runs when the period ends.

### Rationale

Off-chain storage is the only option where the data itself goes away, and it matches what RetinaX already does with records. Its cost is operational: someone must run and prove the deletion.

## Consequences

- The contracts do not meet this decision today. Until they do, names and emergency contacts should not be entered, and the [patient guide](../patient-guide.md) says so.
- Data already written to a public network cannot be recalled. Test networks should only hold fictional people.
- Account addresses, consents and audit entries remain linkable to each other. Using a new address for each clinic reduces this.
- `purge_expired_record` reclaims storage. By itself it is not erasure under Article 17.

## Follow-up work

1. Replace `User.name` and the emergency contact with commitments or off-chain references.
2. Require a salt for the profile and insurance hashes, or move them off chain.
3. An erasure procedure and log for operators, with a list of every place that holds copies.
4. A data protection impact assessment before any real patient is registered.

## Open legal questions

1. After off-chain erasure, are the remaining address, commitment and event history anonymous, or still personal data?
2. Is a salted hash acceptable, or is a perfectly hiding commitment required?
3. Who is the controller: the clinic, RetinaX, or both jointly? What is the role of the network's validators?
4. Do validators and archives outside the EEA make every write an international transfer?
5. How do national retention duties for medical records limit erasure in each country where RetinaX is used?
6. May the audit trail keep the address of a person whose data was erased, and for how long?
7. Can a patient validly consent to an entry that cannot be erased, when consent must be as easy to withdraw as to give?

## Sources

- EDPB, [Guidelines 02/2025 on processing of personal data through blockchain technologies](https://www.edpb.europa.eu/system/files/2026-07/edpb_guidelines_202502_blockchain_v2_en.pdf), version 2.0, 7 July 2026
- CNIL, [Blockchain and the GDPR](https://cnil.fr/en/blockchain-and-gdpr-solutions-responsible-use-blockchain-context-personal-data), 2018
- [GDPR, Articles 17 and 19](https://eur-lex.europa.eu/eli/reg/2016/679/oj)
- Stellar, [State archival](https://developers.stellar.org/docs/learn/fundamentals/contract-development/storage/state-archival) and [history archives](https://developers.stellar.org/docs/validators/admin-guide/publishing-history-archives)
