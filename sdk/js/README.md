# @retinax/sdk (TypeScript, partial)

Minimal typed client for the RetinaX `vision_records` Soroban contract.

> Status: partial / in-progress. Covers the common flows (register, add record, grant/revoke access, read record). Bindings are hand-written; generate full bindings with `stellar contract bindings typescript` as the contract surface stabilizes.

## Install

```bash
npm install @retinax/sdk @stellar/stellar-sdk
```

## Quick start

```ts
import { Keypair } from "@stellar/stellar-sdk";
import { RetinaXSDK } from "@retinax/sdk";

const sdk = RetinaXSDK.forNetwork("testnet", {
  rpcUrl: "https://soroban-testnet.stellar.org",
  contractId: process.env.VISION_RECORDS_CONTRACT_ID!,
  signer: Keypair.fromSecret(process.env.SECRET_KEY!),
});

const patient = "G...PATIENT...";
const provider = sdk.signer.publicKey();

await sdk.register(provider, "Ophthalmologist", "Dr. Example");
const id = await sdk.addRecord({
  patient,
  provider,
  recordType: "Examination",
  dataHash: "deadbeef",
});
await sdk.grantAccess({ patient, grantee: "G...GRANTEE...", level: "Read", durationSeconds: 3600 });
const record = await sdk.getRecord(id);
console.log(record);
await sdk.revokeAccess(patient, "G...GRANTEE...");
```

## Notes

- Method names/argument shapes follow the `vision_records` contract (`register_user`, `add_record`, `grant_access`, `revoke_access`, `get_record`).
- The client signs and submits transactions using the provided `Keypair`.
- For full, generated bindings run:

  ```bash
  stellar contract bindings typescript --contract-id <ID> --network testnet --output-dir ./generated
  ```
