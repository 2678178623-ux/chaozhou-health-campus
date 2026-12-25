import { photos } from './campus-photos.mjs';
// After npm run build: node scripts/package-campus.mjs [--cover photo.jpg] [--origin https://example.org]
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, realpath, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: { cover, origin } } = parseArgs({
  options: { cover: { type: 'string' }, origin: { type: 'string' } },
});
const base = origin && new URL(origin);
if (base && (base.protocol !== 'https:' || base.href !== base.origin + '/')) {
  throw new Error('--origin must be a public HTTPS origin without a path, credentials or query.');
}
const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
const out = join(root, 'artifacts', 'qr-web');
const zip = join(root, 'artifacts', '云上校园-公开体验包.zip');

const files = new Map();
async function include(name) {
  const path = join(dist, name);
  if (await realpath(path) !== path) throw new Error('Unexpected link in build: ' + name);
  const bytes = await readFile(path);
  files.set(name, bytes);
  return bytes.toString('utf8');
}
let html = await include('index.html');
const entry = html.match(/src="\/(assets\/index-[\w-]+\.js)"/)?.[1];
const style = html.match(/href="\/(assets\/index-[\w-]+\.css)"/)?.[1];
if (!entry || !style) throw new Error('Unexpected build entry or stylesheet. Run npm run build first.');
const app = await include(entry);
const world = app.match(/import\("\.\/(world-[\w-]+\.js)"\)/)?.[1];
if (!world) throw new Error('Missing 3D module in entry.');
const code = app + await include('assets/' + world) + await include(style);
for (const [name] of code.matchAll(/\/media\/[\w-]+\.(?:webp|png)/g)) {
  if (!photos.includes(name.slice(1))) throw new Error('Review new media before publishing: ' + name);
}
for (const name of ['favicon.png', 'apple-touch-icon.png', ...photos]) await include(name);

const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? '云上校园';
const description = html.match(/<meta name="description" content="([^"]+)"/)?.[1] ?? title;
const meta = [
  '<meta property="og:type" content="website" />',
  '<meta property="og:locale" content="zh_CN" />',
  `<meta property="og:title" content="${title}" />`,
  `<meta property="og:description" content="${description}" />`,
];
if (base) meta.push(`<meta property="og:url" content="${base.href}" />`);
if (cover) {
  const bytes = await readFile(resolve(cover));
  const ext = bytes.readUInt32BE() === 0x89504e47 ? 'png' : bytes.readUInt16BE() === 0xffd8 ? 'jpg' : null;
  if (!ext) throw new Error('--cover expects a 16:9 JPEG or PNG.');
  const name = 'campus-cover.' + ext;
  files.set(name, bytes);
  meta.push(
    `<meta property="og:image" content="${base?.origin ?? ''}/${name}" />`,
    `<meta property="og:image:alt" content="${title}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
  );
}
html = html.replace('</head>', () => '  ' + meta.join('\n    ') + '\n  </head>');
files.set('index.html', Buffer.from(html));

// A directory upload must match the ZIP. Remove only obsolete generated bundles
// and covers, and stop on any unrelated file instead of publishing or erasing it.
for (const dir of [out, join(out, 'assets'), join(out, 'media')]) {
  await mkdir(dir, { recursive: true });
  if (await realpath(dir) !== dir) throw new Error('Unexpected output path: ' + dir);
}
const old = [];
for (const dir of ['', 'assets', 'media']) {
  for (const item of await readdir(join(out, dir), { withFileTypes: true })) {
    if (!dir && item.isDirectory() && ['assets', 'media'].includes(item.name)) continue;
    const name = dir ? dir + '/' + item.name : item.name;
    if (item.isFile() && files.has(name)) continue;
    if (!item.isFile() || !/^(assets\/(index|world)-[\w-]+\.(js|css)|campus-cover\.(png|jpg))$/.test(name)) {
      throw new Error('Unexpected file in publish folder: ' + name);
    }
    old.push(name);
  }
}
for (const [name, bytes] of files) await writeFile(join(out, name), bytes);
for (const name of old) await unlink(join(out, name));

// Python's standard library stores portable forward-slash paths, including on Windows.
execFileSync('python', ['-I', '-c', `
from pathlib import Path
import sys, zipfile
folder, archive = map(Path, sys.argv[1:3])
names = sys.argv[3:]
with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for name in names:
        z.write(folder / name, name)
with zipfile.ZipFile(archive) as z:
    if z.namelist() != names or any(z.read(name) != (folder / name).read_bytes() for name in names):
        raise ValueError('Archive verification failed')
`, out, zip, ...files.keys()]);
console.log(`Verified ${files.size} files, including ${photos.length} campus images.\n${out}\n${zip}`);
