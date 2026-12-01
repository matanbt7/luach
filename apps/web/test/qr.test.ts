// Our own QR encoder (apps/web/src/qr.js) must produce codes a standard reader decodes.
import {describe, expect, it} from 'vitest';
import jsQR from 'jsqr';
import {QR} from '../src/qr.js';

function decode(text: string): string | null {
  const q = QR.encode(text);
  const scale = 6, border = 4, dim = (q.size + border * 2) * scale;
  const px = new Uint8ClampedArray(dim * dim * 4).fill(255);
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) {
    if (!q.isDark(x, y)) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + border) * scale + dy) * dim + (x + border) * scale + dx) * 4;
      px[i] = px[i + 1] = px[i + 2] = 0;
    }
  }
  return jsQR(px, dim, dim)?.data ?? null;
}

describe('QR encoder', () => {
  it('pairing links decode exactly', () => {
    for (const url of [
      'http://192.168.1.23:8770/admin.html#pair=Zx9-aQ_31kLmN0pQrStUvW',
      'http://10.0.0.5:8770/admin.html#pair=AAAAAAAAAAAAAAAAAAAAAA&setup=1',
      'http://172.16.200.201:8770/admin.html',
    ]) expect(decode(url)).toBe(url);
  });
  it('short and long texts, Hebrew in UTF-8', () => {
    for (const t of ['1', 'בית הכנסת', 'x'.repeat(150)]) expect(decode(t)).toBe(t);
  });
});
