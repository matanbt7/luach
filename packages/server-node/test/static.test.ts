import {mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterAll, describe, expect, it} from 'vitest';
import {isAllowedHost, isLoopbackAddress, isLoopbackHost} from '../src/http.ts';
import {mimeFor, readStatic, safeSegments} from '../src/static.ts';

describe('safeSegments', () => {
  it('accepts normal paths', () => {
    expect(safeSegments('/board.html')).toEqual(['board.html']);
    expect(safeSegments('/assets/app.js')).toEqual(['assets', 'app.js']);
    expect(safeSegments('/')).toEqual(['index.html']);
    expect(safeSegments('/fonts/')).toEqual(['fonts', 'index.html']);
    expect(safeSegments('/%D7%9C%D7%95%D7%97.png')).toEqual(['לוח.png']);
  });

  it.each([
    '/..%2f..%2fetc/passwd', '/..', '/a/../b', '/%2e%2e/x', '/.env', '/a/.git/config', '/a%5cb', '/a%00b',
    '/C:%5cx', '/x.html::$DATA', '/nul', '/con.txt', '/a.', '/a%20', '//etc/passwd', '/a//b', '/%E0%A4%A', 'relative',
  ])('rejects %s', (p) => {
    expect(safeSegments(p)).toBeNull();
  });
});

describe('readStatic', () => {
  const root = mkdtempSync(join(tmpdir(), 'luach-static-'));
  const www = join(root, 'www');
  mkdirSync(join(www, 'sub'), {recursive: true});
  writeFileSync(join(www, 'board.html'), 'board');
  writeFileSync(join(root, 'outside.txt'), 'secret');
  let symlinked = false;
  try {
    symlinkSync(join(root, 'outside.txt'), join(www, 'link.txt'));
    symlinked = true;
  } catch {
    // Windows without symlink rights: skip that case
  }
  afterAll(() => rmSync(root, {recursive: true, force: true}));

  it('serves files with a MIME type', async () => {
    const f = await readStatic(www, '/board.html');
    expect(f?.type).toBe('text/html; charset=utf-8');
    expect(new TextDecoder().decode(f!.body)).toBe('board');
  });

  it('no directories, no escapes, no symlinks out of the root', async () => {
    expect(await readStatic(www, '/sub')).toBeNull();
    expect(await readStatic(www, '/sub/')).toBeNull();
    expect(await readStatic(www, '/..%2foutside.txt')).toBeNull();
    expect(await readStatic(join(root, 'missing'), '/board.html')).toBeNull();
    if (symlinked) expect(await readStatic(www, '/link.txt')).toBeNull();
  });

  it('mime map', () => {
    expect(mimeFor('a.js')).toBe('text/javascript; charset=utf-8');
    expect(mimeFor('a.WOFF2')).toBe('font/woff2');
    expect(mimeFor('a.exe')).toBe('application/octet-stream');
  });
});

describe('host and loopback checks', () => {
  it.each(['127.0.0.1', '127.0.0.1:8770', '192.168.1.5:8770', '[::1]:8770', '[fe80::1]', 'localhost', 'localhost:8770', 'luach.local', 'tv-1.Local:8770'])(
    'allows %s', (h) => expect(isAllowedHost(h)).toBe(true));
  it.each([undefined, '', 'evil.com', 'localhost.evil.com', '127.0.0.1.nip.io', 'local', '.local', 'a..local', '[::1', '[evil]:80', 'x:y:z', '1.2.3.4:99999x'])(
    'rejects %s', (h) => expect(isAllowedHost(h)).toBe(false));

  it('loopback', () => {
    expect(isLoopbackAddress('127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopbackAddress('::1')).toBe(true);
    expect(isLoopbackAddress('192.168.1.2')).toBe(false);
    expect(isLoopbackAddress(undefined)).toBe(false);
    expect(isLoopbackHost('127.0.0.1:8770')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('192.168.1.2:8770')).toBe(false);
  });
});
