/*!
 * qr.js - minimal, self-contained QR Code generator for the Luach TV spike.
 * Byte mode (UTF-8), error-correction level M, versions 1-10 (up to 213 bytes),
 * automatic mask selection. Output: module matrix or an SVG string.
 *
 * Written from the ISO/IEC 18004 algorithm. The structure (Reed-Solomon over GF(256),
 * block interleaving, function-pattern drawing, mask penalty) follows the well-known
 * public designs of Kazuhiko Arase's "qrcode-generator" (MIT) and Project Nayuki's
 * "QR Code generator library" (MIT); no code was copied verbatim.
 *
 * MIT License
 *
 * Copyright (c) 2026 Luach project contributors
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * Usage:
 *   QR.toSvg('http://192.168.1.20:8770/phone.html', { size: 320 })  -> '<svg ...>'
 *   QR.encode(text) -> { size, version, mask, isDark(x, y) }
 */
(function (global) {
  'use strict';

  // Level M tables, index = version (index 0 unused).
  var ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  var NUM_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var ALIGN_POS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
  ];
  var MAX_VERSION = 10;
  var ECL_BITS_M = 0; // format-info bits for level M are 00

  /** Number of data + ECC bits available in a symbol of this version. */
  function rawDataModules(ver) {
    var r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }

  function dataCodewords(ver) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.prototype.slice.call(new TextEncoder().encode(str));
    var s = unescape(encodeURIComponent(str)), out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  // ---- Reed-Solomon over GF(2^8), primitive polynomial x^8+x^4+x^3+x^2+1 (0x11D)

  function gfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function rsDivisor(degree) {
    var res = [];
    for (var i = 0; i < degree - 1; i++) res.push(0);
    res.push(1);
    var root = 1;
    for (i = 0; i < degree; i++) {
      for (var j = 0; j < res.length; j++) {
        res[j] = gfMul(res[j], root);
        if (j + 1 < res.length) res[j] ^= res[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return res;
  }

  function rsRemainder(data, divisor) {
    var res = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ res.shift();
      res.push(0);
      for (var i = 0; i < divisor.length; i++) res[i] ^= gfMul(divisor[i], factor);
    });
    return res;
  }

  /** Split data into blocks, append ECC to each, interleave. */
  function addEccAndInterleave(data, ver) {
    var numBlocks = NUM_BLOCKS[ver], eccLen = ECC_PER_BLOCK[ver];
    var raw = Math.floor(rawDataModules(ver) / 8);
    var numShort = numBlocks - (raw % numBlocks);
    var shortLen = Math.floor(raw / numBlocks);
    var div = rsDivisor(eccLen), blocks = [], k = 0, i;
    for (i = 0; i < numBlocks; i++) {
      var dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      var ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0); // placeholder, skipped below
      blocks.push(dat.concat(ecc));
    }
    var out = [];
    for (i = 0; i < blocks[0].length; i++) {
      for (var j = 0; j < blocks.length; j++) {
        if (i !== shortLen - eccLen || j >= numShort) out.push(blocks[j][i]);
      }
    }
    return out;
  }

  // ---- Matrix

  function maskBit(m, x, y) {
    switch (m) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return (x * y) % 2 + (x * y) % 3 === 0;
      case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
      default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
  }

  function buildMatrix(ver, codewords) {
    var size = ver * 4 + 17;
    var mod = [], fn = [], x, y, i, j;
    for (y = 0; y < size; y++) {
      mod.push(new Array(size).fill(false));
      fn.push(new Array(size).fill(false));
    }
    function setFn(px, py, dark) { mod[py][px] = dark; fn[py][px] = true; }

    // Timing patterns.
    for (i = 0; i < size; i++) {
      setFn(6, i, i % 2 === 0);
      setFn(i, 6, i % 2 === 0);
    }
    // Finder patterns + separators.
    [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var xx = c[0] + dx, yy = c[1] + dy;
          if (xx < 0 || xx >= size || yy < 0 || yy >= size) continue;
          var d = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(xx, yy, d !== 2 && d !== 4);
        }
      }
    });
    // Alignment patterns (skip the three that collide with finders).
    var al = ALIGN_POS[ver], n = al.length;
    for (i = 0; i < n; i++) {
      for (j = 0; j < n; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
        for (var ady = -2; ady <= 2; ady++) {
          for (var adx = -2; adx <= 2; adx++) {
            setFn(al[i] + adx, al[j] + ady, Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
          }
        }
      }
    }

    function drawFormat(mask) {
      var data = (ECL_BITS_M << 3) | mask, rem = data, k;
      for (k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((data << 10) | rem) ^ 0x5412;
      function b(idx) { return ((bits >>> idx) & 1) !== 0; }
      for (k = 0; k <= 5; k++) setFn(8, k, b(k));
      setFn(8, 7, b(6));
      setFn(8, 8, b(7));
      setFn(7, 8, b(8));
      for (k = 9; k < 15; k++) setFn(14 - k, 8, b(k));
      for (k = 0; k < 8; k++) setFn(size - 1 - k, 8, b(k));
      for (k = 8; k < 15; k++) setFn(8, size - 15 + k, b(k));
      setFn(8, size - 8, true); // the always-dark module
    }
    drawFormat(0); // reserve the area; redrawn with the chosen mask below

    if (ver >= 7) {
      var vrem = ver;
      for (i = 0; i < 12; i++) vrem = (vrem << 1) ^ ((vrem >>> 11) * 0x1F25);
      var vbits = (ver << 12) | vrem;
      for (i = 0; i < 18; i++) {
        var bit = ((vbits >>> i) & 1) !== 0;
        var a = size - 11 + (i % 3), bb = Math.floor(i / 3);
        setFn(a, bb, bit);
        setFn(bb, a, bit);
      }
    }

    // Data placement: zig-zag in 2-module columns from the bottom-right, skipping column 6.
    var bitIdx = 0, total = codewords.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var c = 0; c < 2; c++) {
          x = right - c;
          var upward = ((right + 1) & 2) === 0;
          y = upward ? size - 1 - vert : vert;
          if (!fn[y][x] && bitIdx < total) {
            mod[y][x] = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
        }
      }
    }

    function applyMask(m) {
      for (var yy = 0; yy < size; yy++) {
        for (var xx = 0; xx < size; xx++) {
          if (!fn[yy][xx] && maskBit(m, xx, yy)) mod[yy][xx] = !mod[yy][xx];
        }
      }
    }

    function runPenalty(get) {
      var p = 0, run = 1;
      for (var q = 1; q < size; q++) {
        if (get(q) === get(q - 1)) run++;
        else { if (run >= 5) p += run - 2; run = 1; }
      }
      if (run >= 5) p += run - 2;
      return p;
    }

    var FINDER_A = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var FINDER_B = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    function matchAt(get, start, pat) {
      for (var q = 0; q < 11; q++) if ((get(start + q) ? 1 : 0) !== pat[q]) return false;
      return true;
    }

    function penalty() {
      var p = 0, dark = 0, yy, xx;
      for (yy = 0; yy < size; yy++) {
        var row = mod[yy];
        var getRow = function (q) { return row[q]; };
        p += runPenalty(getRow);
        for (xx = 0; xx + 11 <= size; xx++) {
          if (matchAt(getRow, xx, FINDER_A) || matchAt(getRow, xx, FINDER_B)) p += 40;
        }
      }
      for (xx = 0; xx < size; xx++) {
        var col = xx;
        var getCol = function (q) { return mod[q][col]; };
        p += runPenalty(getCol);
        for (yy = 0; yy + 11 <= size; yy++) {
          if (matchAt(getCol, yy, FINDER_A) || matchAt(getCol, yy, FINDER_B)) p += 40;
        }
      }
      for (yy = 0; yy < size - 1; yy++) {
        for (xx = 0; xx < size - 1; xx++) {
          var v = mod[yy][xx];
          if (v === mod[yy][xx + 1] && v === mod[yy + 1][xx] && v === mod[yy + 1][xx + 1]) p += 3;
        }
      }
      for (yy = 0; yy < size; yy++) for (xx = 0; xx < size; xx++) if (mod[yy][xx]) dark++;
      var totalMods = size * size;
      p += Math.floor(Math.abs(dark * 20 - totalMods * 10) / totalMods) * 10;
      return p;
    }

    var best = 0, bestPenalty = Infinity;
    for (var m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      var pen = penalty();
      if (pen < bestPenalty) { best = m; bestPenalty = pen; }
      applyMask(m); // XOR again = undo
    }
    applyMask(best);
    drawFormat(best);

    return {
      size: size,
      version: ver,
      mask: best,
      isDark: function (px, py) {
        return px >= 0 && px < size && py >= 0 && py < size && mod[py][px];
      }
    };
  }

  function encode(text) {
    var bytes = utf8Bytes(String(text)), ver, capBits = 0, ccBits = 8;
    for (ver = 1; ver <= MAX_VERSION; ver++) {
      capBits = dataCodewords(ver) * 8;
      ccBits = ver <= 9 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= capBits) break;
    }
    if (ver > MAX_VERSION) throw new Error('QR: text too long (' + bytes.length + ' bytes)');

    var bits = [];
    function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(0x4, 4); // byte mode
    put(bytes.length, ccBits);
    bytes.forEach(function (b) { put(b, 8); });
    put(0, Math.min(4, capBits - bits.length)); // terminator
    put(0, (8 - (bits.length % 8)) % 8);        // byte align
    for (var pad = 0xEC; bits.length < capBits; pad ^= 0xEC ^ 0x11) put(pad, 8);

    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[i + k];
      data.push(v);
    }
    return buildMatrix(ver, addEccAndInterleave(data, ver));
  }

  function toSvg(text, opts) {
    opts = opts || {};
    var q = encode(text);
    var border = opts.border == null ? 4 : opts.border;
    var dim = q.size + border * 2, d = [];
    for (var y = 0; y < q.size; y++) {
      for (var x = 0; x < q.size; x++) {
        if (q.isDark(x, y)) d.push('M' + (x + border) + ',' + (y + border) + 'h1v1h-1z');
      }
    }
    var sizeAttr = opts.size ? ' width="' + opts.size + '" height="' + opts.size + '"' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '"' + sizeAttr +
      ' shape-rendering="crispEdges" role="img" aria-label="QR code">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="' + (opts.light || '#ffffff') + '"/>' +
      '<path d="' + d.join('') + '" fill="' + (opts.dark || '#000000') + '"/></svg>';
  }

  var api = { encode: encode, toSvg: toSvg, _test: { gfMul: gfMul, rsDivisor: rsDivisor, rsRemainder: rsRemainder } };
  global.QR = api;
})(globalThis);

/** ESM export for the web app (copied from apps/android-spike/.../qr.js; keep in sync). */
export const QR = globalThis.QR;

