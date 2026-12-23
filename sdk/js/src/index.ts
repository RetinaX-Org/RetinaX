import {
  Address,
  Contract,
  Keypair,
  TransactionBuilder,
  TimeoutInfinite,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";

export type NetworkName = "local" | "testnet" | "futurenet" | "mainnet";

export interface RetinaXClientOptions {
  /** Soroban RPC URL. */
  rpcUrl: string;
  /** Network passphrase (e.g. Networks.TESTNET). */
  networkPassphrase: string;
  /** vision_records contract ID. */
  contractId: string;
  /** Signer used for submitting transactions. */
  signer: Keypair;
}

export interface AddRecordInput {
  patient: string;
  provider: string;
  /** Contract record type enum variant name (e.g. "Examination", "Prescription", ...). */
  recordType: string;
  /** Hash/opaque reference to off-chain record data. */
  dataHash: string;
}

export interface GrantAccessInput {
  patient: string;
  grantee: string;
  /** AccessLevel enum variant name (e.g. "Read", "Write", "Full"). */
  level: string;
  durationSeconds: number;
}

const NETWORK_PASSPHRASES: Record<NetworkName, string> = {
  local: "Standalone Network ; February 2017",
  testnet: "Test SDF Network ; September 2015",
  futurenet: "Test SDF Future Network ; October 2022",
  mainnet: "Public Global Stellar Network ; September 2015",
};

export function networkPassphrase(network: NetworkName): string {
  return NETWORK_PASSPHRASES[network];
}

/**
 * Minimal typed client for the RetinaX `vision_records` contract.
 *
 * It covers the common flows used in the docs: register, add record,
 * grant/revoke access, and read a record. Methods build, simulate, sign and
 * submit a transaction, then return the decoded return value.
 */
export class RetinaXSDK {
  readonly server: rpc.Server;
  readonly contract: Contract;
  readonly signer: Keypair;
  readonly networkPassphrase: string;
  readonly contractId: string;

  constructor(options: RetinaXClientOptions) {
    this.server = new rpc.Server(options.rpcUrl);
    this.contract = new Contract(options.contractId);
    this.signer = options.signer;
    this.networkPassphrase = options.networkPassphrase;
    this.contractId = options.contractId;
  }

  static forNetwork(
    network: NetworkName,
    options: Omit<RetinaXClientOptions, "networkPassphrase"> & { networkPassphrase?: string },
  ): RetinaXSDK {
    return new RetinaXSDK({
      ...options,
      networkPassphrase: options.networkPassphrase ?? networkPassphrase(network),
    });
  }

  /** Register a user (caller must have ManageUsers permission). */
  async register(user: string, role: string, name: string): Promise<void> {
    await this.invoke("register_user", [
      this.address(this.signer.publicKey()),
      this.address(user),
      this.enumValue("Role", role),
      nativeToScVal(name, { type: "string" }),
    ]);
  }

  /** Add a vision record. Returns the new record id. */
  async addRecord(input: AddRecordInput): Promise<bigint> {
    const out = await this.invoke("add_record", [
      this.address(this.signer.publicKey()),
      this.address(input.patient),
      this.address(input.provider),
      this.enumValue("RecordType", input.recordType),
      nativeToScVal(input.dataHash, { type: "string" }),
    ]);
    return this.asBigInt(out);
  }

  /** Grant record access from a patient to a grantee. */
  async grantAccess(input: GrantAccessInput): Promise<void> {
    await this.invoke("grant_access", [
      this.address(this.signer.publicKey()),
      this.address(input.patient),
      this.address(input.grantee),
      this.enumValue("AccessLevel", input.level),
      nativeToScVal(input.durationSeconds, { type: "u64" }),
    ]);
  }

  /** Revoke a grantee's access. */
  async revokeAccess(patient: string, grantee: string): Promise<void> {
    await this.invoke("revoke_access", [
      this.address(this.signer.publicKey()),
      this.address(patient),
      this.address(grantee),
    ]);
  }

  /** Read a vision record by id. */
  async getRecord(recordId: number | bigint): Promise<unknown> {
    const out = await this.invoke("get_record", [
      this.address(this.signer.publicKey()),
      nativeToScVal(recordId, { type: "u64" }),
    ]);
    return out;
  }

  // ---- internal helpers ----

  private address(value: string): xdr.ScVal {
    return new Address(value).toScVal();
  }

  private enumValue(_enumName: string, variant: string): xdr.ScVal {
    // Soroban enums are encoded as a Vec whose first element is the Symbol
    // variant name when they have no payload (unit variants).
    return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol(variant)]);
  }

  private asBigInt(value: unknown): bigint {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") return BigInt(value);
    if (typeof value === "string") return BigInt(value);
    throw new Error(`expected integer return value, got ${typeof value}`);
  }

  private async invoke(method: string, args: xdr.ScVal[]): Promise<unknown> {
    const account = await this.server.getAccount(this.signer.publicKey());
    const tx = new TransactionBuilder(account, {
      fee: "100",
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(this.contract.call(method, ...args))
      .setTimeout(TimeoutInfinite)
      .build();

    const prepared = await this.server.prepareTransaction(tx);
    prepared.sign(this.signer);
    const sent = await this.server.sendTransaction(prepared);

    if (sent.status === "ERROR") {
      throw new Error(`transaction submission failed: ${sent.status}`);
    }

    const hash = sent.hash;
    for (;;) {
      const res = await this.server.getTransaction(hash);
      if (res.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        const retval = res.returnValue;
        return retval ? scValToNative(retval) : undefined;
      }
      if (res.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new Error(`transaction failed: ${hash}`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

export default RetinaXSDK;
