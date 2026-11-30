// Storage interfaces. The HTTP layer (app.ts) holds all the rules (revisions, migrations, holy
// lock, validation); a store only persists bytes. The Kotlin server implements the same three.
import type {DocEnvelope, DocName, HolySchedulePost} from '@luach/contract';

export interface NamedDoc extends DocEnvelope {
  name: DocName;
}

export interface DocStore {
  /** Current envelope as stored (maybe an older schemaVersion), or null if never written. */
  get(name: DocName): Promise<DocEnvelope | null>;
  /** Persists every doc or none of them (crash-safe). Keeps the last N revisions of each. */
  write(docs: NamedDoc[]): Promise<void>;
}

export interface AssetStore {
  has(sha256: string): Promise<boolean>;
  get(sha256: string): Promise<Uint8Array | null>;
  /** Caller verified the hash and type. Throws QuotaError when the quota would be exceeded. */
  put(sha256: string, bytes: Uint8Array): Promise<void>;
  delete(sha256: string): Promise<boolean>;
  usedBytes(): Promise<number>;
}

export interface TokenRecord {
  id: string;
  name: string;
  /** SHA-256 hex of the token. The token itself is never stored. */
  hash: string;
  createdAt: string;
  lastSeen: string | null;
}

export interface DeviceState {
  deviceId: string;
  tokens: TokenRecord[];
  timeOffsetMs: number;
  holy: (HolySchedulePost & {postedAt: string}) | null;
}

export interface DeviceStore {
  load(): Promise<DeviceState>;
  save(state: DeviceState): Promise<void>;
}

export class QuotaError extends Error {
  constructor(readonly usedBytes: number, readonly quotaBytes: number) {
    super(`asset quota exceeded (${usedBytes} of ${quotaBytes} bytes used)`);
    this.name = 'QuotaError';
  }
}
