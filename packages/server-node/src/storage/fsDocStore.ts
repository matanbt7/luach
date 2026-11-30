// docs/<name>.json (current) + docs/<name>.revs/<rev>.json (last N revisions).
// Multi-document writes go through a roll-forward journal so a crash never leaves half a batch.
import {promises as fs} from 'node:fs';
import {join} from 'node:path';
import {DocEnvelopeSchema, LIMITS, type DocEnvelope, type DocName} from '@luach/contract';
import {atomicWrite, fsyncDir, readJsonFile, removeStaleTemps, renameWithRetry, writeTemp} from './atomic.ts';
import type {DocStore, NamedDoc} from './types.ts';

const JOURNAL = 'batch.journal.json';

interface JournalEntry {
  tmp: string;
  target: string;
}

export class FsDocStore implements DocStore {
  private readonly dir: string;
  private readonly cache = new Map<DocName, DocEnvelope | null>();

  private constructor(dataDir: string, private readonly keepRevs: number) {
    this.dir = join(dataDir, 'docs');
  }

  static async open(dataDir: string, keepRevs: number = LIMITS.docRevisionsKept): Promise<FsDocStore> {
    const s = new FsDocStore(dataDir, keepRevs);
    await fs.mkdir(s.dir, {recursive: true});
    await s.recoverJournal();
    await removeStaleTemps(s.dir);
    return s;
  }

  private current(name: DocName): string {
    return join(this.dir, `${name}.json`);
  }

  private revDir(name: DocName): string {
    return join(this.dir, `${name}.revs`);
  }

  private revFile(name: DocName, rev: number): string {
    return join(this.revDir(name), `${String(rev).padStart(10, '0')}.json`);
  }

  /** A crash after the journal was written but before every rename finished: finish the renames. */
  private async recoverJournal(): Promise<void> {
    const journalPath = join(this.dir, JOURNAL);
    let entries: JournalEntry[] | undefined;
    try {
      entries = (await readJsonFile(journalPath)) as JournalEntry[] | undefined;
    } catch {
      entries = undefined; // torn journal: the batch never committed, temps are removed below
      await fs.rm(journalPath, {force: true});
    }
    if (!entries) return;
    for (const e of entries) {
      const tmp = join(this.dir, e.tmp);
      const target = join(this.dir, e.target);
      try {
        await renameWithRetry(tmp, target);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err; // already renamed
      }
    }
    await fs.rm(journalPath, {force: true});
    await fsyncDir(this.dir);
  }

  async get(name: DocName): Promise<DocEnvelope | null> {
    if (this.cache.has(name)) return this.cache.get(name)!;
    let doc: DocEnvelope | null = null;
    try {
      doc = parseEnvelope(await readJsonFile(this.current(name)));
    } catch {
      doc = await this.newestGoodRevision(name); // corrupted current file: fall back
    }
    this.cache.set(name, doc);
    return doc;
  }

  private async newestGoodRevision(name: DocName): Promise<DocEnvelope | null> {
    let files: string[];
    try {
      files = (await fs.readdir(this.revDir(name))).filter((f) => f.endsWith('.json')).sort().reverse();
    } catch {
      return null;
    }
    for (const f of files) {
      try {
        const doc = parseEnvelope(await readJsonFile(join(this.revDir(name), f)));
        if (doc) return doc;
      } catch {
        // try the previous one
      }
    }
    return null;
  }

  async write(docs: NamedDoc[]): Promise<void> {
    for (const d of docs) await fs.mkdir(this.revDir(d.name), {recursive: true});
    const bodies = docs.map((d) => JSON.stringify({rev: d.rev, schemaVersion: d.schemaVersion, data: d.data}));
    try {
      if (docs.length === 1) {
        await atomicWrite(this.current(docs[0]!.name), bodies[0]!);
      } else {
        const entries: JournalEntry[] = [];
        for (let i = 0; i < docs.length; i++) {
          const target = this.current(docs[i]!.name);
          const tmp = await writeTemp(target, bodies[i]!);
          entries.push({tmp: relative(this.dir, tmp), target: relative(this.dir, target)});
        }
        // The batch commits when the journal exists; recoverJournal() rolls it forward after a crash.
        await atomicWrite(join(this.dir, JOURNAL), JSON.stringify(entries));
        for (const e of entries) await renameWithRetry(join(this.dir, e.tmp), join(this.dir, e.target));
        await fs.rm(join(this.dir, JOURNAL), {force: true});
        await fsyncDir(this.dir);
      }
    } finally {
      for (const d of docs) this.cache.delete(d.name);
    }
    // Revision history is a convenience (undo / recovery), written after the commit.
    for (let i = 0; i < docs.length; i++) {
      const d = docs[i]!;
      await atomicWrite(this.revFile(d.name, d.rev), bodies[i]!);
      await this.prune(d.name);
    }
  }

  private async prune(name: DocName): Promise<void> {
    const files = (await fs.readdir(this.revDir(name))).filter((f) => /^\d{10}\.json$/.test(f)).sort();
    const excess = files.slice(0, Math.max(0, files.length - this.keepRevs));
    await Promise.all(excess.map((f) => fs.rm(join(this.revDir(name), f), {force: true})));
  }

  /** Revision numbers kept for `name`, oldest first. */
  async revisions(name: DocName): Promise<number[]> {
    try {
      return (await fs.readdir(this.revDir(name)))
        .filter((f) => /^\d{10}\.json$/.test(f))
        .sort()
        .map((f) => Number(f.slice(0, 10)));
    } catch {
      return [];
    }
  }
}

function relative(dir: string, file: string): string {
  return file.slice(dir.length + 1);
}

function parseEnvelope(raw: unknown): DocEnvelope | null {
  if (raw === undefined) return null;
  const r = DocEnvelopeSchema.safeParse(raw);
  if (!r.success) throw new Error('corrupt document envelope');
  return r.data as DocEnvelope;
}
