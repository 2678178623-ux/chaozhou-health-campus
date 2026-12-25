# 云上校园源码包

这是当前可维护的项目源码与运行资源包，已由 ChatGPT 协助整理，包含豆包角色与 WorkBuddy 玩法接入。当前源码是主版本，旧 WorkBuddy 文件快照不包含在此源码包中。

## 文件夹说明

- `src/` 为 TypeScript 源码、小游戏资源和角色模型。
- `public/` 为网页使用的照片、音频、字体与公共静态资源。
- `tests/` 为 Vitest 测试。
- `scripts/` 为素材处理与构建脚本。
- `.github/workflows/` 为 GitHub Pages 自动发布工作流。
- `docs/` 为项目汇总、来源说明与发布文档。
- 根目录 HTML、Vite、TypeScript 与 npm 文件负责应用入口、依赖和构建。

## 本地运行

```bash
npm ci
npm run dev
```

生产构建和测试命令如下。

```bash
npm test
npm run build
```

源码包不含 `node_modules/` 和生成后的 `dist/`。运行 `npm run build` 会重新生成 `dist/`。

## GitHub Pages 发布

先在 GitHub 创建一个空仓库。然后双击源码包根目录的 `开始上传到GitHub.cmd`，按提示填写仓库 HTTPS 地址并确认上传。完成后，在 GitHub 仓库 Settings → Pages 中选择 GitHub Actions。详细步骤见 `docs/github-pages-deploy.md`。

约 2.1 GB 的原始参考素材、历史构建和渲染输出不随源码包上传。相关大目录已写入 `.gitignore`。本机核验日志不公开。素材准备脚本使用通用目录参数，不含本机用户路径。包含原始素材哈希核验的两项测试会在素材未提供时自动跳过。
