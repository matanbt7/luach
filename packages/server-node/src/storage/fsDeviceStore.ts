// device.json: device id, paired tokens (hashed), clock offset, persisted holy windows.
import {randomUUID} from 'node:crypto';
import {promises as fs} from 'node:fs';
import {join} from 'node:path';
import {HolySchedulePostSchema} from '@luach/contract';
import {atomicWrite, readJsonFile} from './atomic.ts';
import type {DeviceState, DeviceStore} from './types.ts';

export class FsDeviceStore implements DeviceStore {
  private readonly file: string;
  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'device.json');
  }

  async load(): Promise<DeviceState> {
    await fs.mkdir(this.dataDir, {recursive: true});
    let raw: Partial<DeviceState> | undefined;
    try {
      raw = (await readJsonFile(this.file)) as Partial<DeviceState> | undefined;
    } catch {
      // Corrupt device.json: start clean. Tokens are lost (phones re-pair) and the holy schedule is
      // empty, which fails closed until the board reposts it. Never fails open.
      raw = undefined;
    }
    return {
      deviceId: typeof raw?.deviceId === 'string' ? raw.deviceId : randomUUID(),
      tokens: Array.isArray(raw?.tokens) ? raw.tokens : [],
      timeOffsetMs: Number.isFinite(raw?.timeOffsetMs) ? raw!.timeOffsetMs! : 0,
      holy: validHoly(raw?.holy),
    };
  }

  async save(state: DeviceState): Promise<void> {
    await atomicWrite(this.file, JSON.stringify(state, null, 1));
  }
}

function validHoly(raw: unknown): DeviceState['holy'] {
  if (!raw || typeof raw !== 'object') return null;
  const {postedAt, ...rest} = raw as {postedAt?: unknown};
  const r = HolySchedulePostSchema.safeParse(rest);
  return r.success && typeof postedAt === 'string' ? {...r.data, postedAt} : null;
}