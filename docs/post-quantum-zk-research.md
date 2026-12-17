# Post-Quantum ZK Migration: Research and Roadmap

- **Status**: Phase 1 complete (#266)
- **Scope**: `contracts/zk_verifier`, `sdk/zk_prover`

As quantum computing capabilities advance, the security of traditional elliptic-curve cryptography (like the BN254 alt-bn128 curve currently used by the `zk_verifier` Soroban smart contract) will be threatened by Shor's algorithm. This document analyzes post-quantum zero-knowledge (ZK) alternatives and outlines a strategy for migrating the RetinaX-Org ecosystem to quantum-resistant proofs.

## Threat Model

The `zk_verifier` smart contract currently evaluates Zero-Knowledge Succinct Non-Interactive Arguments of Knowledge (zk-SNARKs) based on:
1. **BN254 (alt_bn128) Elliptic Curve**: A pairing-friendly elliptic curve of order $r \approx 2^{254}$.
2. **Groth16 & KZG-PLONK Protocols**: Protocols whose computational soundness rests on the Discrete Logarithm Problem (DLP) in $\mathbb{G}_1, \mathbb{G}_2$ and the Computational Bilinear Diffie-Hellman (CBDH) assumption in $\mathbb{G}_T$.

### Quantum Vulnerability (Shor's Algorithm)
Shor's algorithm solves abelian hidden subgroup problems and discrete logarithms in polynomial time:
$$\mathcal{O}((\log N)^3)$$
When a cryptanalytically relevant quantum computer (CRQC) becomes viable, an attacker can:
- Recover toxic waste parameters $(\alpha, \beta, \gamma, \delta)$ from trusted setups.
- Solve discrete logs to forge proofs of arbitrary false statements.
- Bypass access control in [`contracts/zk_verifier/src/lib.rs`](../contracts/zk_verifier/src/lib.rs) and falsify optometry data in [`contracts/vision_records`](../contracts/vision_records).

## Comparison of ZK Technologies

| Feature | Pre-Quantum SNARK (BN254) | STARKs (e.g. FRI-based) | Post-Quantum SNARKs | Lattice-based ZK |
| :--- | :--- | :--- | :--- | :--- |
| **Security Assumption** | Elliptic Curve pairings / DLOG (Vulnerable to Quantum) | Collision-resistant Hash Functions (Quantum Resistant) | Hash Functions or Lattices | Learning With Errors (LWE) / SIS (Quantum Resistant) |
| **Trusted Setup** | Required (Toxic waste problem) | Transparent (No setup required) | Varies (Some transparent) | Varies |
| **Proof Size** | Very Small (~200-300 bytes) | Large (10-100+ KB) | Medium-Large | Medium (Can be optimized) |
| **Prover Time** | Moderate to Fast | Very Fast | Slower (currently) | Fast (Lattice operations are efficient linear algebra) |
| **Verification Cost** | Constant / Low (Pairing operations dominate) | Poly-logarithmic (Scales well, but base cost of multi-hashing is higher than SNARKs) | Variable | Low-Medium (Depends on protocol) |
| **Soroban Feasibility** | **Excellent:** Supported currently, very low instruction budget footprint. | **Challenging:** Verifying large hash paths across 100KB proofs exceeds the current 100KB cross-contract call payload limit and may breach the CPU instruction budget without native host precompiles (e.g., `keccak256` or `poseidon`). | **Developing:** Wasm efficiency is improving, but proof sizes and compute cost still push limits. | **Promising but Immature:** Very fast operations but standards and tooling (like Circom) are not widely adopted yet for general-purpose circuits. |

## Migration Roadmap

A sudden transition to a post-quantum proof system is risky: larger proofs do not fit the current `AccessRequest` struct, and verification needs a larger Soroban execution budget. Migration is therefore phased.

### Phase 1: Architectural Abstraction & Extensibility (Complete in #266)
- [x] Defined [`ProofSystemId`](../contracts/zk_verifier/src/verifier.rs) enum supporting:
  - `Groth16Bn254` (ID 1)
  - `PlonkBn254` (ID 2)
  - `StarkFri` (ID 3)
  - `LatticeZk` (ID 4)
- [x] Introduced [`ExtensibleProof`](../contracts/zk_verifier/src/verifier.rs) envelope.
- [x] Implemented strict validation and rejection of invalid proof system identifiers (`ProofValidationError::InvalidProofSystemId` -> `ContractError::InvalidProofSystem`).
- [x] Added unit and integration test suite in [`contracts/zk_verifier/tests/test_post_quantum_readiness.rs`](../contracts/zk_verifier/tests/test_post_quantum_readiness.rs).

### Phase 2: Soroban Host Hash Precompiles & SDK Updates
- [ ] Implement prototype STARK FRI verifier in `contracts/zk_verifier/src/stark.rs`.
- [ ] Propose Stellar Core host functions for high-speed Blake3/Poseidon hash execution to satisfy CPU instruction limits for 40KB+ Merkle auth paths.
- [ ] Extend [`sdk/zk_prover`](../sdk/zk_prover) to generate STARK execution traces for identity and consent circuits.

### Phase 3: Dual-Verification & Deprecation Period
- [ ] Deploy contract upgrade introducing parallel verification paths:
  - `request.proof_type == ProofSystemId::Groth16Bn254`: BN254 pairing evaluation.
  - `request.proof_type == ProofSystemId::StarkFri`: STARK FRI verification.
- [ ] Emit on-chain deprecation warnings for legacy BN254 proof submissions.
- [ ] Port the `identity`, `zk_voting` and `vision_records` circuits to the new toolchain (for example, from Circom to Cairo or Winterfell).
- [ ] Migrate optometry clinics and vision health clients to STARK prover client toolchain.

### Phase 4: Full Cutover & Legacy Purge
- [ ] Disable `ProofSystemId::Groth16Bn254` on-chain.
- [ ] Purge `ark-bn254` and elliptic curve pairing routines from contract binary, saving Wasm code size and attack surface.

`// TODO: post-quantum migration` annotations mark the code that Phases 2 to 4 will change, in `contracts/zk_verifier/src/lib.rs` and `contracts/zk_verifier/src/verifier.rs`.
