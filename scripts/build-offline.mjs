import { build } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { photos as media } from './campus-photos.mjs';

// Keep the server build's output directory untouched. This bundle has no
// imports, network requests, service workers or local server requirements.
const result = await build({
  publicDir: false,
  build: {
    write: false, modulePreload: false, cssCodeSplit: false, assetsInlineLimit: Infinity,
    rollupOptions: { input: 'src/main.ts', output: { format: 'iife', inlineDynamicImports: true } },
  },
});
const chunks = result.output.filter(file => file.type === 'chunk');
if (chunks.length !== 1 || chunks[0].dynamicImports.length || chunks[0].imports.length) {
  throw new Error('Expected one self-contained script chunk');
}
let code = chunks[0].code;

const MIME_BY_EXT = {
  '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav',
};
function assetDataUri(file) {
  const mime = MIME_BY_EXT[extname(file.fileName).toLowerCase()] ?? 'application/octet-stream';
  const bytes = Buffer.isBuffer(file.source) ? file.source : Buffer.from(file.source);
  return `data:${mime};base64,` + bytes.toString('base64');
}

// Vite 会把经 `?url` 引入、运行时再按 URL 加载的处理型资源（如小游戏的
// hud-ref.css / stick.css）作为独立 asset 输出；assetsInlineLimit 不会内联
// 已编译的 CSS。这里把 JS 中引用到的所有产物路径统一替换成 data URI，
// 保证最终只有一个不依赖外部 assets 的 HTML。
const emittedAssets = result.output.filter(file => file.type === 'asset');
const referencedAssets = emittedAssets.filter(file => {
  const base = file.fileName.split('/').pop();
  return code.includes(file.fileName) || code.includes(base);
});
for (const file of referencedAssets) {
  const base = file.fileName.split('/').pop();
  const uri = assetDataUri(file);
  // 长 token 先替换，避免只替换文件名后留下 "/assets/" 前缀。
  for (const token of [`/${file.fileName}`, file.fileName, base]) {
    code = code.split(token).join(uri);
  }
}
for (const file of emittedAssets) {
  if (code.includes(file.fileName)) {
    throw new Error('Offline bundle still references emitted asset: ' + file.fileName);
  }
}

// 启动样式 = 未被 `?url` 按需引用的 CSS（即主样式包）。被按需加载的小游戏
// 样式保留为 data URI，在进入对应玩法时才由 <link> 注入，避免污染首屏。
const lazyCss = new Set(referencedAssets.filter(f => f.fileName.endsWith('.css')));
const startupStyles = emittedAssets.filter(f => f.fileName.endsWith('.css') && !lazyCss.has(f));
if (startupStyles.length === 0) throw new Error('Missing startup stylesheet');
function imageDataUri(path, bytes) {
  const ext = extname(path).toLowerCase();
  const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
    : ext === '.svg' ? 'image/svg+xml'
    : `image/${ext.slice(1)}`;
  return `data:${mime};base64,` + bytes.toString('base64');
}
async function embedded(path) {
  return imageDataUri(path, await readFile('public' + path));
}
const photos = {};
for (const file of media) {
  const path = '/' + file;
  photos[path] = await embedded(path);
}
// 兜底：精选清单之外、但代码确实引用的图片（例如 .jpg 角色立绘）一并内联；
// 读不到文件直接让构建失败，避免离线包在 file:// 下出现图片 404。
const referencedImages = new Set(
  [...code.matchAll(/\/media\/[\w.-]+\.(?:webp|png|jpe?g|gif|svg)/g)].map(match => match[0]),
);
for (const path of referencedImages) {
  if (photos[path]) continue;
  try {
    photos[path] = await embedded(path);
  } catch {
    throw new Error('Missing standalone image: ' + path);
  }
}
const music = 'data:audio/mp4;base64,' + (await readFile('public/media/campus-music.m4a')).toString('base64');
const sounds = {};
for (const name of ['gatling', 'rocket', 'collapse', 'hit', 'defeat', 'equip']) {
  sounds[name] = 'data:audio/wav;base64,' + (await readFile(`public/media/campus-${name}.wav`)).toString('base64');
}
let html = await readFile('index.html','utf8');
for (const icon of ['/apple-touch-icon.png', '/favicon.png']) {
  html = html.replace(icon, await embedded(icon));
}
const startupCss = startupStyles.map(file => file.source).join('\n');
const script = 'const __CAMPUS_IMAGES__=' + JSON.stringify(photos) + ';\nconst __CAMPUS_MUSIC__=' + JSON.stringify(music) + ';\nconst __CAMPUS_SOUNDS__=' + JSON.stringify(sounds) + ';\n' + code;
html = html.replace('</head>', () => '<style>' + startupCss + '</style></head>')
  .replace('<script type="module" src="/src/main.ts"></script>',
    () => '<script>' + script.replace(/<\/script/gi, '<\\/script') + '</script>');
if (/\b(?:src|href)="\//.test(html.split('<script>')[0]) || !html.includes(code.slice(-80))) {
  throw new Error('Unresolved file references in standalone page');
}
if (/(?:src|href)="\.?\/?assets\//.test(html)) {
  throw new Error('Standalone page still references an external /assets file');
}
await mkdir('artifacts',{recursive:true});
const output = 'artifacts/云上校园-离线沙盘.html';
await writeFile(output,html);
console.log(output, Buffer.byteLength(html), 'bytes,', Object.keys(photos).length, 'images');
