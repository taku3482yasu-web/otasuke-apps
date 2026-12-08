// サイトのアイコン (PNG) を作る: node tools/make-icons.mjs
// 深緑の背景に、オレンジと白の浮き輪（＝お助け）。4倍で描いて縮めてなめらかにする
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const BG = rgb('#0f5f56');
const ORANGE = rgb('#f2662b');
const WHITE = rgb('#fff8ee');
const SHADOW = rgb('#0a4740');

// scale: 浮き輪の大きさ (maskable は小さめ)
function color(x, y, scale) {
  const dx = x - 0.5, dy = y - 0.5;
  const r = Math.hypot(dx, dy) / scale;
  const rs = Math.hypot(dx - 0.012, dy - 0.02) / scale; // 影
  const R1 = 0.2, R2 = 0.4;
  if (r >= R1 && r <= R2) {
    const a = (Math.atan2(dy, dx) + Math.PI * 2 + Math.PI / 4) % (Math.PI * 2);
    return Math.floor(a / (Math.PI / 2)) % 2 ? WHITE : ORANGE;
  }
  if (rs >= R1 && rs <= R2) return SHADOW;
  return BG;
}

function icon(size, scale) {
  const S = 4;
  const px = new Uint8Array(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const acc = [0, 0, 0];
    for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
      const c = color((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size, scale);
      acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
    }
    const i = (y * size + x) * 3;
    px[i] = acc[0] / (S * S); px[i + 1] = acc[1] / (S * S); px[i + 2] = acc[2] / (S * S);
  }
  return png(size, px);
}

function png(size, px) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    Buffer.from(px.buffer, y * size * 3, size * 3).copy(raw, y * (size * 3 + 1) + 1);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('icons', { recursive: true });
writeFileSync('icons/icon-192.png', icon(192, 1));
writeFileSync('icons/icon-512.png', icon(512, 1));
writeFileSync('icons/maskable-512.png', icon(512, 0.78)); // 丸く切られても浮き輪が切れない
writeFileSync('icons/apple-touch-icon.png', icon(180, 1));
writeFileSync('icons/favicon-32.png', icon(32, 1.1));
console.log('icons/ に 5 つ作った');
