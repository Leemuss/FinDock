const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const version = String(pkg.version || '1.2.0').trim();
const minCoreVersion = String(pkg.minCoreVersion || version).trim();

const rendererDir = path.join(rootDir, 'dist', 'renderer');
const releaseDir = path.join(rootDir, 'release');

if (!fs.existsSync(path.join(rendererDir, 'index.html'))) {
  console.error('[hot-bundle] dist/renderer/index.html not found. Run `npm run build` first.');
  process.exit(1);
}

const files = {};
function walk(dir, relBase = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walk(full, rel);
    } else if (entry.isFile()) {
      files[rel] = fs.readFileSync(full).toString('base64');
    }
  }
}

walk(rendererDir);

const hash = crypto.createHash('sha256');
for (const key of Object.keys(files).sort()) {
  hash.update(key, 'utf-8');
  hash.update('\0', 'utf-8');
  hash.update(files[key], 'utf-8');
  hash.update('\n', 'utf-8');
}
const sha256 = hash.digest('hex').toLowerCase();

const manifest = {
  version,
  minCoreVersion,
  builtAtUtc: new Date().toISOString(),
  sha256,
  files,
};

fs.mkdirSync(releaseDir, { recursive: true });
const outFile = path.join(releaseDir, `findock-hot-bundle-${version}.json.gz`);
const gzipped = zlib.gzipSync(Buffer.from(JSON.stringify(manifest), 'utf-8'), { level: 9 });
fs.writeFileSync(outFile, gzipped);

console.log(
  `[hot-bundle] Built ${path.basename(outFile)} (${(gzipped.length / 1024).toFixed(1)} KB, ${Object.keys(files).length} files, minCore=${minCoreVersion}, sha256=${sha256.slice(0, 12)}...)`,
);
