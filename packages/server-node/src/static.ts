// A deliberately tiny static file handler: GET/HEAD only, no directory listing, no dotfiles,
// every path segment decoded and checked on its own, and the final real path must stay inside
// the root (symlinks included). Anything suspicious is a plain 404.
import {promises as fs} from 'node:fs';
import {join, resolve, sep} from 'node:path';

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  wasm: 'application/wasm',
  // the TV app, served by a shul PC for installing streamers on the same network
  apk: 'application/vnd.android.package-archive',
};

export function mimeFor(file: string): string {
  const dot = file.lastIndexOf('.');
  return (dot >= 0 && MIME[file.slice(dot + 1).toLowerCase()]) || 'application/octet-stream';
}

// Windows reserved device names (CON, NUL, COM1...), with or without an extension.
const WIN_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\\/:*?"<>|\u0000-\u001f\u007f]/;

/**
 * Maps a raw (still percent-encoded) URL pathname to safe relative segments, or null.
 * "/" maps to index.html. Exported for unit tests.
 */
export function safeSegments(rawPathname: string): string[] | null {
  if (!rawPathname.startsWith('/')) return null;
  const parts = rawPathname.slice(1).split('/');
  if (parts.length > 16) return null;
  if (parts[parts.length - 1] === '') parts[parts.length - 1] = 'index.html';
  const out: string[] = [];
  for (const raw of parts) {
    let seg: string;
    try {
      seg = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (seg === '' || seg.length > 128) return null;
    if (seg.startsWith('.')) return null; // ".", "..", dotfiles
    if (BAD_CHARS.test(seg)) return null; // encoded "/" or "\", drive letters, NTFS streams
    if (seg.endsWith('.') || seg.endsWith(' ')) return null; // Windows strips these silently
    if (WIN_RESERVED.test(seg)) return null;
    out.push(seg);
  }
  return out;
}

export interface StaticFile {
  body: Uint8Array;
  type: string;
}

export async function readStatic(root: string, rawPathname: string): Promise<StaticFile | null> {
  const segs = safeSegments(rawPathname);
  if (!segs) return null;
  let realRoot: string;
  try {
    realRoot = await fs.realpath(resolve(root));
  } catch {
    return null;
  }
  const candidate = join(realRoot, ...segs);
  try {
    const real = await fs.realpath(candidate);
    if (!real.startsWith(realRoot + sep)) return null;
    const st = await fs.stat(real);
    if (!st.isFile() || st.size > 50 * 1024 * 1024) return null;
    return {body: new Uint8Array(await fs.readFile(real)), type: mimeFor(real)};
  } catch {
    return null;
  }
}
