// Content-addressed images: assets/<sha256>. Same bytes, same name, so writes are idempotent.
import {promises as fs} from 'node:fs';
import {join} from 'node:path';
import {atomicWrite, removeStaleTemps} from './atomic.ts';
import {QuotaError, type AssetStore} from './types.ts';

const NAME = /^[0-9a-f]{64}$/;

export class FsAssetStore implements AssetStore {
  private used = 0;
  private constructor(private readonly dir: string, private readonly quotaBytes: number) {}

  static async open(dataDir: string, quotaBytes: number): Promise<FsAssetStore> {
    const s = new FsAssetStore(join(dataDir, 'assets'), quotaBytes);
    await fs.mkdir(s.dir, {recursive: true});
    await removeStaleTemps(s.dir);
    for (const name of await fs.readdir(s.dir)) {
      if (NAME.test(name)) s.used += (await fs.stat(join(s.dir, name))).size;
    }
    return s;
  }

  private file(sha: string): string {
    if (!NAME.test(sha)) throw new Error('bad asset id');
    return join(this.dir, sha);
  }

  async has(sha: string): Promise<boolean> {
    try {
      return (await fs.stat(this.file(sha))).isFile();
    } catch {
      return false;
    }
  }

  async get(sha: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await fs.readFile(this.file(sha)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  async put(sha: string, bytes: Uint8Array): Promise<void> {
    if (await this.has(sha)) return;
    if (this.used + bytes.byteLength > this.quotaBytes) throw new QuotaError(this.used, this.quotaBytes);
    this.used += bytes.byteLength; // reserve before the await so parallel uploads cannot overshoot
    try {
      await atomicWrite(this.file(sha), bytes);
    } catch (e) {
      this.used -= bytes.byteLength;
      throw e;
    }
  }

  async delete(sha: string): Promise<boolean> {
    const f = this.file(sha);
    try {
      const {size} = await fs.stat(f);
      await fs.rm(f);
      this.used -= size;
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw e;
    }
  }

  async usedBytes(): Promise<number> {
    return this.used;
  }
}
