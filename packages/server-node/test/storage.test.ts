import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, describe, expect, it} from 'vitest';
import {defaultContent, defaultSettings} from '@luach/contract';
import {FsAssetStore} from '../src/storage/fsAssetStore.ts';
import {FsDeviceStore} from '../src/storage/fsDeviceStore.ts';
import {FsDocStore} from '../src/storage/fsDocStore.ts';
import {QuotaError} from '../src/storage/types.ts';

const dirs: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), 'luach-store-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, {recursive: true, force: true});
});

describe('FsDocStore', () => {
  it('writes atomically and keeps the last N revisions', async () => {
    const dir = tmp();
    const s = await FsDocStore.open(dir, 3);
    expect(await s.get('settings')).toBeNull();
    for (let rev = 1; rev <= 5; rev++) await s.write([{name: 'settings', rev, schemaVersion: 1, data: {n: rev}}]);
    expect(await s.get('settings')).toEqual({rev: 5, schemaVersion: 1, data: {n: 5}});
    expect(await s.revisions('settings')).toEqual([3, 4, 5]);
    expect(readdirSync(join(dir, 'docs')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    // A fresh process reads the same thing.
    const again = await FsDocStore.open(dir, 3);
    expect((await again.get('settings'))?.rev).toBe(5);
  });

  it('writes a batch of documents', async () => {
    const dir = tmp();
    const s = await FsDocStore.open(dir);
    await s.write([
      {name: 'settings', rev: 1, schemaVersion: 1, data: defaultSettings()},
      {name: 'content', rev: 1, schemaVersion: 1, data: defaultContent()},
    ]);
    expect((await s.get('settings'))?.rev).toBe(1);
    expect((await s.get('content'))?.rev).toBe(1);
    expect(existsSync(join(dir, 'docs', 'batch.journal.json'))).toBe(false);
  });

  it('rolls a committed batch forward after a crash', async () => {
    const dir = tmp();
    const s = await FsDocStore.open(dir);
    await s.write([{name: 'settings', rev: 1, schemaVersion: 1, data: {v: 'old'}}]);
    // Simulate: temps written + journal committed, then power cut before the renames.
    const docs = join(dir, 'docs');
    writeFileSync(join(docs, '.settings.json.aa.tmp'), JSON.stringify({rev: 2, schemaVersion: 1, data: {v: 'new'}}));
    writeFileSync(join(docs, '.content.json.bb.tmp'), JSON.stringify({rev: 1, schemaVersion: 1, data: {v: 'new'}}));
    writeFileSync(join(docs, 'batch.journal.json'), JSON.stringify([
      {tmp: '.settings.json.aa.tmp', target: 'settings.json'},
      {tmp: '.content.json.bb.tmp', target: 'content.json'},
    ]));
    const recovered = await FsDocStore.open(dir);
    expect((await recovered.get('settings'))?.data).toEqual({v: 'new'});
    expect((await recovered.get('content'))?.rev).toBe(1);
    expect(readdirSync(docs).filter((f) => f.endsWith('.tmp') || f.includes('journal'))).toEqual([]);
  });

  it('drops an uncommitted batch (temps without a journal)', async () => {
    const dir = tmp();
    const s = await FsDocStore.open(dir);
    await s.write([{name: 'settings', rev: 1, schemaVersion: 1, data: {v: 'old'}}]);
    writeFileSync(join(dir, 'docs', '.settings.json.cc.tmp'), JSON.stringify({rev: 2, schemaVersion: 1, data: {v: 'new'}}));
    const reopened = await FsDocStore.open(dir);
    expect((await reopened.get('settings'))?.data).toEqual({v: 'old'});
  });

  it('falls back to the newest good revision when the current file is corrupt', async () => {
    const dir = tmp();
    const s = await FsDocStore.open(dir);
    await s.write([{name: 'content', rev: 1, schemaVersion: 1, data: {a: 1}}]);
    await s.write([{name: 'content', rev: 2, schemaVersion: 1, data: {a: 2}}]);
    writeFileSync(join(dir, 'docs', 'content.json'), '{"rev": 3, "sch');
    const reopened = await FsDocStore.open(dir);
    expect(await reopened.get('content')).toEqual({rev: 2, schemaVersion: 1, data: {a: 2}});
  });
});

describe('FsAssetStore', () => {
  const id = (n: number) => n.toString(16).padStart(64, '0');

  it('stores, reads, deletes and tracks usage', async () => {
    const dir = tmp();
    const s = await FsAssetStore.open(dir, 100);
    await s.put(id(1), new Uint8Array(40));
    await s.put(id(1), new Uint8Array(40)); // idempotent
    expect(await s.usedBytes()).toBe(40);
    expect((await s.get(id(1)))?.byteLength).toBe(40);
    expect(await s.get(id(2))).toBeNull();
    expect(await (await FsAssetStore.open(dir, 100)).usedBytes()).toBe(40);
    expect(await s.delete(id(1))).toBe(true);
    expect(await s.delete(id(1))).toBe(false);
    expect(await s.usedBytes()).toBe(0);
  });

  it('enforces the quota', async () => {
    const s = await FsAssetStore.open(tmp(), 100);
    await s.put(id(1), new Uint8Array(60));
    await expect(s.put(id(2), new Uint8Array(60))).rejects.toBeInstanceOf(QuotaError);
    expect(await s.has(id(2))).toBe(false);
  });

  it('refuses ids that are not a sha256', async () => {
    const s = await FsAssetStore.open(tmp(), 100);
    await expect(s.get('../device.json')).rejects.toThrow();
  });
});

describe('FsDeviceStore', () => {
  it('starts clean, round-trips, and fails closed on corruption', async () => {
    const dir = tmp();
    const s = new FsDeviceStore(dir);
    const st = await s.load();
    expect(st).toMatchObject({tokens: [], timeOffsetMs: 0, holy: null});
    st.timeOffsetMs = 1234;
    st.holy = {validFrom: '2026-12-01T00:00:00.000Z', validTo: '2027-03-01T00:00:00.000Z', windows: [], postedAt: '2026-12-01T00:00:00.000Z'};
    await s.save(st);
    expect(await s.load()).toEqual(st);
    expect(JSON.parse(readFileSync(join(dir, 'device.json'), 'utf8')).deviceId).toBe(st.deviceId);

    writeFileSync(join(dir, 'device.json'), JSON.stringify({...st, holy: {validFrom: 'garbage', windows: []}}));
    expect((await s.load()).holy).toBeNull(); // invalid schedule -> none -> locked (503)
    writeFileSync(join(dir, 'device.json'), '{"tok');
    expect(await s.load()).toMatchObject({tokens: [], holy: null});
  });
});
