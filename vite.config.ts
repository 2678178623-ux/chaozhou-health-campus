import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';

const [githubOwner, githubRepository] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
const isGitHubUserSite = Boolean(
  githubOwner && githubRepository && githubRepository.toLowerCase() === `${githubOwner}.github.io`.toLowerCase(),
);
const base = githubRepository ? (isGitHubUserSite ? '/' : `/${githubRepository}/`) : '/';

/**
 * 首屏加速：点「开始探索」之后才会用到的三维场景分包与校园伙伴模型，
 * 提前在 HTML 里用低优先级声明。浏览器解析 HTML 时就会与主脚本并行下载，
 * 既不抢开场选角页的渲染，等真正进入时又基本已经就绪。
 */
function preloadSceneAssets(): Plugin {
  let basePath = '/';
  return {
    name: 'campus-preload-scene-assets',
    apply: 'build',
    configResolved(config) {
      basePath = config.base.endsWith('/') ? config.base : `${config.base}/`;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const tags: string[] = [];
        const seen = new Set<string>();
        const addChunk = (chunk: (typeof bundle)[string] | undefined) => {
          if (!chunk || chunk.type !== 'chunk' || seen.has(chunk.fileName)) return;
          seen.add(chunk.fileName);
          const href = `${basePath}${chunk.fileName}`;
          // 入口静态依赖已由 Vite 写入 modulepreload，这里只补场景分包独有的文件。
          if (!html.includes(href)) {
            tags.push(`<link rel="modulepreload" crossorigin fetchpriority="low" href="${href}">`);
          }
          for (const imported of chunk.imports ?? []) addChunk(bundle[imported]);
        };
        for (const output of Object.values(bundle)) {
          if (output.type !== 'chunk' || !output.isDynamicEntry) continue;
          const source = output.facadeModuleId ?? '';
          if (/[\\/]src[\\/](?:world|mascot-assets)\.ts$/.test(source)) addChunk(output);
        }
        for (const output of Object.values(bundle)) {
          if (output.type !== 'asset') continue;
          if (/(?:^|\/)(?:xiaodaidai|jiaozi|naiwa|doubao|juzi)-[^/]*\.glb$/.test(output.fileName)) {
            tags.push(`<link rel="preload" as="fetch" crossorigin fetchpriority="low" href="${basePath}${output.fileName}">`);
          }
        }
        if (!tags.length) return html;
        return html.replace('</head>', () => `  ${tags.join('\n  ')}\n</head>`);
      },
    },
  };
}

export default defineConfig({
  base,
  plugins: [preloadSceneAssets()],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        'dorm-027': fileURLToPath(new URL('./dorm-027.html', import.meta.url)),
      },
    },
  },
});
