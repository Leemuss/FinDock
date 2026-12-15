#!/usr/bin/env node
/**
 * Deterministic high-DPI FinDock ("Candles-in-Dock") app icon generator.
 * Produces:
 *   - build/icon.png (512x512 RGBA PNG for macOS / electron-builder)
 *   - build/icon-1024.png (1024x1024 RGBA PNG)
 *   - build/icon.ico (Windows multi-resolution ICO: 256, 64, 48, 32, 16)
 *   - build/icon.svg (Vector source)
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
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

function distToSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay;
  const h = denom > 0 ? Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom)) : 0;
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - (halfW - r);
  const qy = Math.abs(py - cy) - (halfH - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdDockCradle(px, py) {
  const strokeHalf = 2.4;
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

function sdCandle(px, py, cx, bodyTop, bodyBottom, wickTop, wickBottom, halfW) {
  const bodyCy = (bodyTop + bodyBottom) / 2;
  const bodyHalfH = (bodyBottom - bodyTop) / 2;
  const dBody = sdRoundedBox(px, py, cx, bodyCy, halfW, bodyHalfH, 1.35);
  const dWick = distToSegment(px, py, cx, wickTop, cx, wickBottom) - 1.05;
  return Math.min(dBody, dWick);
}

function renderFinDockPng(size, samples = 3, opts = {}) {
  const { round = false, adaptiveForeground = false } = opts;
  const rgba = new Uint8Array(size * size * 4);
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
          let px = (x + (sx + 0.5) / samples) * scale;
          let py = (y + (sy + 0.5) / samples) * scale;

          if (adaptiveForeground) {
            // Map 108dp adaptive canvas so 64x64 artwork sits comfortably inside the 66dp safe zone
            px = 32 + (px - 32) / 0.64;
            py = 32 + (py - 32) / 0.64;
          }

          const dBox = round
            ? Math.hypot(px - 32, py - 32) - 29.6
            : sdRoundedBox(px, py, 32, 32, 28.8, 28.8, 13.5);
          if (dBox > 0) continue;

          // Deep financial navy -> Apple blue -> cyan-teal gradient
          const t = Math.max(0, Math.min(1, (px * 0.42 + py * 0.58 - 4) / 56));
          let bgR, bgG, bgB;
          if (t < 0.5) {
            const k = t * 2;
            bgR = 15 * (1 - k) + 29 * k;
            bgG = 23 * (1 - k) + 78 * k;
            bgB = 42 * (1 - k) + 216 * k;
          } else {
            const k = (t - 0.5) * 2;
            bgR = 29 * (1 - k) + 14 * k;
            bgG = 78 * (1 - k) + 165 * k;
            bgB = 216 * (1 - k) + 233 * k;
          }

          const sheen = Math.max(0, 1 - Math.hypot((px - 19) / 34, (py - 12) / 26));
          bgR = Math.min(255, bgR + sheen * 28);
          bgG = Math.min(255, bgG + sheen * 30);
          bgB = Math.min(255, bgB + sheen * 26);

          if (dBox > -1.4) {
            const edgeFade = Math.max(0, 1 - Math.abs(dBox + 0.7) / 0.7);
            const topFade = Math.max(0, 1 - py / 34);
            const rimBoost = edgeFade * topFade * 40;
            bgR = Math.min(255, bgR + rimBoost);
            bgG = Math.min(255, bgG + rimBoost);
            bgB = Math.min(255, bgB + rimBoost);
          }

          // Three ascending candlestick bars + trend channel line + U-dock cradle
          const dC1 = sdCandle(px, py, 21.5, 26.5, 34.0, 23.0, 36.5, 2.7);
          const dC2 = sdCandle(px, py, 32.0, 21.0, 31.0, 17.5, 34.5, 2.7);
          const dC3 = sdCandle(px, py, 42.5, 14.8, 25.5, 11.8, 29.0, 2.7);
          const dTrend = distToSegment(px, py, 16.5, 34.8, 47.5, 16.2) - 1.15;
          const dDock = sdDockCradle(px, py);

          if (dC3 <= 0) {
            // Highlighted rising red candle (A-share bullish accent)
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
          } else if (dTrend <= 0) {
            accR += 125;
            accG += 211;
            accB += 252;
            accA += 255;
          } else {
            accR += bgR;
            accG += bgG;
            accB += bgB;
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

  return encodeRgbaPng(size, size, rgba);
}

function buildIcoFromPngs(entries) {
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  const buffers = [header];

  for (let i = 0; i < count; i++) {
    const { size, png } = entries[i];
    const base = 6 + i * 16;
    header[base] = size >= 256 ? 0 : size;
    header[base + 1] = size >= 256 ? 0 : size;
    header[base + 2] = 0;
    header[base + 3] = 0;
    header.writeUInt16LE(1, base + 4);
    header.writeUInt16LE(32, base + 6);
    header.writeUInt32LE(png.length, base + 8);
    header.writeUInt32LE(offset, base + 12);
    offset += png.length;
    buffers.push(png);
  }

  return Buffer.concat(buffers);
}

const buildDir = path.resolve(__dirname, '../build');
fs.mkdirSync(buildDir, { recursive: true });
const docsAssetsDir = path.resolve(__dirname, '../docs/assets');
fs.mkdirSync(docsAssetsDir, { recursive: true });

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="fdBg" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="52%" stop-color="#1d4ed8"/>
      <stop offset="100%" stop-color="#0ea5e9"/>
    </linearGradient>
    <radialGradient id="fdGlow" cx="28%" cy="20%" r="68%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#fdBg)"/>
  <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#fdGlow)"/>
  <line x1="16.5" y1="34.8" x2="47.5" y2="16.2" stroke="#7dd3fc" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="3 3" opacity="0.85"/>
  <g stroke-linecap="round">
    <line x1="21.5" y1="23" x2="21.5" y2="36.5" stroke="#ffffff" stroke-width="2.1"/>
    <rect x="18.8" y="26.5" width="5.4" height="7.5" rx="1.4" fill="#ffffff"/>
    <line x1="32" y1="17.5" x2="32" y2="34.5" stroke="#ffffff" stroke-width="2.1"/>
    <rect x="29.3" y="21" width="5.4" height="10" rx="1.4" fill="#ffffff"/>
    <line x1="42.5" y1="11.8" x2="42.5" y2="29" stroke="#ff6b6b" stroke-width="2.1"/>
    <rect x="39.8" y="14.8" width="5.4" height="10.7" rx="1.4" fill="#ff6b6b"/>
  </g>
  <path d="M15.5 40.5V44.5C15.5 47.3 17.8 49.5 20.5 49.5H43.5C46.2 49.5 48.5 47.3 48.5 44.5V40.5" stroke="#f2f8ff" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

console.log('Generating FinDock icons...');
const png512 = renderFinDockPng(512, 2);
fs.writeFileSync(path.join(buildDir, 'icon.png'), png512);
console.log(`  -> build/icon.png (${png512.length} bytes)`);

const png1024 = renderFinDockPng(1024, 2);
fs.writeFileSync(path.join(buildDir, 'icon-1024.png'), png1024);
console.log(`  -> build/icon-1024.png (${png1024.length} bytes)`);

fs.writeFileSync(path.join(buildDir, 'icon.svg'), iconSvg, 'utf-8');
console.log(`  -> build/icon.svg (${Buffer.byteLength(iconSvg)} bytes)`);

fs.writeFileSync(path.join(docsAssetsDir, 'findock-icon.png'), png512);
fs.writeFileSync(path.join(docsAssetsDir, 'findock-icon.svg'), iconSvg, 'utf-8');
console.log('  -> docs/assets/findock-icon.{png,svg}');

const icoSizes = [256, 64, 48, 32, 16];
const icoEntries = icoSizes.map((s) => ({
  size: s,
  png: renderFinDockPng(s, s <= 64 ? 4 : 2),
}));
const icoBuf = buildIcoFromPngs(icoEntries);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), icoBuf);
console.log(`  -> build/icon.ico (${icoBuf.length} bytes, sizes: ${icoSizes.join(',')})`);

// Android mipmap launcher icons (mdpi -> xxxhdpi) when android/ project exists
const androidResDir = path.resolve(__dirname, '../android/app/src/main/res');
if (fs.existsSync(androidResDir)) {
  const androidDensities = [
    { dir: 'mipmap-mdpi', legacy: 48, fg: 108 },
    { dir: 'mipmap-hdpi', legacy: 72, fg: 162 },
    { dir: 'mipmap-xhdpi', legacy: 96, fg: 216 },
    { dir: 'mipmap-xxhdpi', legacy: 144, fg: 324 },
    { dir: 'mipmap-xxxhdpi', legacy: 192, fg: 432 },
  ];
  for (const d of androidDensities) {
    const outDir = path.join(androidResDir, d.dir);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), renderFinDockPng(d.legacy, 2));
    fs.writeFileSync(
      path.join(outDir, 'ic_launcher_round.png'),
      renderFinDockPng(d.legacy, 2, { round: true }),
    );
    fs.writeFileSync(
      path.join(outDir, 'ic_launcher_foreground.png'),
      renderFinDockPng(d.fg, 2, { adaptiveForeground: true }),
    );
  }
  const drawableDir = path.join(androidResDir, 'drawable');
  fs.mkdirSync(drawableDir, { recursive: true });
  fs.writeFileSync(path.join(drawableDir, 'splash_icon.png'), renderFinDockPng(160, 2));
  console.log('  -> android/app/src/main/res/mipmap-*/ic_launcher*.png + drawable/splash_icon.png');
}
