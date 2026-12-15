import zlib from 'node:zlib';
import { nativeImage, NativeImage } from 'electron';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), rowStart + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 0 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom)) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdRoundedBox(
  px: number,
  py: number,
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  r: number,
): number {
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdDockCradle(px: number, py: number): number {
  const strokeHalf = 2.5;
  const leftX = 15.5;
  const rightX = 48.5;
  const topY = 40.5;
  const bottomY = 49.5;
  const arcR = 5.0;

  const dLeft = distToSegment(px, py, leftX, topY, leftX, bottomY - arcR);
  const dRight = distToSegment(px, py, rightX, topY, rightX, bottomY - arcR);
  const dBottom = distToSegment(px, py, leftX + arcR, bottomY, rightX - arcR, bottomY);

  const lcx = leftX + arcR;
  const lcy = bottomY - arcR;
  const dArcL =
    px <= lcx && py >= lcy
      ? Math.abs(Math.hypot(px - lcx, py - lcy) - arcR)
      : Math.min(Math.hypot(px - leftX, py - lcy), Math.hypot(px - lcx, py - bottomY));

  const rcx = rightX - arcR;
  const rcy = bottomY - arcR;
  const dArcR =
    px >= rcx && py >= rcy
      ? Math.abs(Math.hypot(px - rcx, py - rcy) - arcR)
      : Math.min(Math.hypot(px - rightX, py - rcy), Math.hypot(px - rcx, py - bottomY));

  return Math.min(dLeft, dRight, dBottom, dArcL, dArcR) - strokeHalf;
}

function sdCandle(
  px: number,
  py: number,
  cx: number,
  bodyTop: number,
  bodyBottom: number,
  wickTop: number,
  wickBottom: number,
  halfW: number,
): number {
  const bodyCy = (bodyTop + bodyBottom) / 2;
  const bodyHalfH = (bodyBottom - bodyTop) / 2;
  const dBody = sdRoundedBox(px, py, cx, bodyCy, halfW, bodyHalfH, 1.35);
  const dWick = distToSegment(px, py, cx, wickTop, cx, wickBottom) - 1.1;
  return Math.min(dBody, dWick);
}

/**
 * Renders the crisp 32x32 anti-aliased FinDock ("Candles-in-Dock") icon
 * for Windows system tray, taskbar & macOS menu bar.
 */
export function createAppTrayIcon(): NativeImage {
  const size = 32;
  const rgba = new Uint8Array(size * size * 4);
  const samples = 4;
  const invSamples2 = 1 / (samples * samples);
  const scale = 64 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) * scale;
          const py = (y + (sy + 0.5) / samples) * scale;

          const dBox = sdRoundedBox(px, py, 32, 32, 28.8, 28.8, 13.5);
          if (dBox > 0) continue;

          const dC1 = sdCandle(px, py, 21.5, 26.5, 34.0, 23.0, 36.5, 2.8);
          const dC2 = sdCandle(px, py, 32.0, 21.0, 31.0, 17.5, 34.5, 2.8);
          const dC3 = sdCandle(px, py, 42.5, 14.8, 25.5, 11.8, 29.0, 2.8);
          const dDock = sdDockCradle(px, py);

          if (dC3 <= 0) {
            accR += 255;
            accG += 107;
            accB += 107;
            accA += 255;
          } else if (dC1 <= 0 || dC2 <= 0) {
            accR += 255;
            accG += 255;
            accB += 255;
            accA += 255;
          } else if (dDock <= 0) {
            accR += 242;
            accG += 248;
            accB += 255;
            accA += 255;
          } else {
            const t = Math.max(0, Math.min(1, (px * 0.42 + py * 0.58 - 4) / 56));
            if (t < 0.5) {
              const k = t * 2;
              accR += 15 * (1 - k) + 29 * k;
              accG += 23 * (1 - k) + 78 * k;
              accB += 42 * (1 - k) + 216 * k;
            } else {
              const k = (t - 0.5) * 2;
              accR += 29 * (1 - k) + 14 * k;
              accG += 78 * (1 - k) + 165 * k;
              accB += 216 * (1 - k) + 233 * k;
            }
            accA += 255;
          }
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(accR * invSamples2);
      rgba[idx + 1] = Math.round(accG * invSamples2);
      rgba[idx + 2] = Math.round(accB * invSamples2);
      rgba[idx + 3] = Math.round(accA * invSamples2);
    }
  }

  const pngBuffer = encodeRgbaPng(size, size, rgba);
  const img = nativeImage.createFromBuffer(pngBuffer, { width: size, height: size, scaleFactor: 2 });
  return process.platform === 'darwin' ? img.resize({ width: 18, height: 18 }) : img;
}
