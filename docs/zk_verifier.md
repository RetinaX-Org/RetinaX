# ZK Verifier: Batch Proof Verification

`zk_verifier::verify_batch` verifies several Groth16 proofs against the
contract's configured verification key in one Soroban invocation.

## API

```rust
verify_batch(
    proofs: Vec<Proof>,
    batched_public_inputs: Vec<Vec<BytesN<32>>>,
) -> Result<bool, ContractError>
```

The two outer vectors must have the same non-zero length. Each proof uses the
public-input vector at the same index. A batch is limited to eight proofs by
`MAX_BATCH_SIZE`; oversized, empty, and mismatched batches return
`BatchTooLarge`, `EmptyBatch`, and `BatchLengthMismatch` respectively.

The method returns `Ok(true)` only when every proof verifies and `Ok(false)` as
soon as a structurally valid proof fails its Groth16 pairing check. Malformed
proof components return the same typed validation errors as single-proof
verification. A verification key must be configured before verification.

## Verification strategy

The implementation uses a bounded sequential loop through the existing
`Bn254Verifier` implementation. This shares the contract entrypoint and key
lookup while retaining the exact per-proof validation and pairing semantics.
It intentionally does not claim random-linear-combination verification: the
Soroban host API currently does not expose the low-level primitives needed to
combine independent Groth16 equations safely.

`verify_batch` is a cryptographic primitive. It does not authenticate a user,
consume an access nonce, apply the access whitelist or rate limit, or write an
audit record. Use `verify_access` when those access-control effects are
required.

## Resource bound

`MAX_BATCH_SIZE = 8` bounds worst-case host work and transaction resource use.
The cost is approximately the sum of the individual proof verification costs,
plus one batch dispatch and verification-key lookup. Applications should
benchmark the batch sizes they use against separate `verify_access` calls on
their target network.

## Tests

The unit tests are declared with `mod test;` and cover empty batches, outer
vector length mismatches, the maximum-size bound, and typed malformed-proof
errors.
