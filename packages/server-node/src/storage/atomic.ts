// Crash-safe file writes: write a temp file, fsync it, rename over the target, fsync the directory.
// A power cut leaves either the old file or the new one, never a torn one.
import {randomBytes} from 'node:crypto';
import {promises as fs} from 'node:fs';
import {basename, dirname, join} from 'node:path';

const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** On Windows, antivirus / indexers briefly hold files open; rename then fails with EPERM. Retry a little. */
export async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? '';
      if (!RETRYABLE.has(code) || attempt >= 8) throw e;
      await new Promise((r) => setTimeout(r, 15 * (attempt + 1)));
    }
  }
}

export async function fsyncDir(dir: string): Promise<void> {
  // Directories cannot be opened for fsync on Windows; NTFS metadata is journaled anyway.
  if (process.platform === 'win32') return;
  let fh: fs.FileHandle | undefined;
  try {
    fh = await fs.open(dir, 'r');
    await fh.sync();
  } catch {
    // best effort (some filesystems refuse)
  } finally {
    await fh?.close();
  }
}

export function tmpPathFor(file: string): string {
  return join(dirname(file), `.${basename(file)}.${randomBytes(6).toString('hex')}.tmp`);
}

/** Writes `data` to a fresh temp file next to `file` and fsyncs it. Returns the temp path. */
export async function writeTemp(file: string, data: string | Uint8Array): Promise<string> {
  const tmp = tmpPathFor(file);
  const fh = await fs.open(tmp, 'wx');
  try {
    await fh.writeFile(data);
    await fh.sync();
  } finally {
    await fh.close();
  }
  return tmp;
}

export async function atomicWrite(file: string, data: string | Uint8Array): Promise<void> {
  const tmp = await writeTemp(file, data);
  try {
    await renameWithRetry(tmp, file);
  } catch (e) {
    await fs.rm(tmp, {force: true});
    throw e;
  }
  await fsyncDir(dirname(file));
}

/** Removes leftover temp files from an interrupted write. */
export async function removeStaleTemps(dir: string): Promise<void> {
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return;
  }
  await Promise.all(names.filter((n) => n.startsWith('.') && n.endsWith('.tmp')).map((n) => fs.rm(join(dir, n), {force: true})));
}

export async function readJsonFile(file: string): Promise<unknown | undefined> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
  return JSON.parse(text) as unknown;
}

/** Serializes async critical sections (rev check + write must not interleave). */
export class Mutex {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn, fn);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
