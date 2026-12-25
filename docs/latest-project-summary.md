# 云上校园项目最新汇总

截至 2026 年 12 月 25 日

## 项目内容

“广东潮州卫生健康职业学院·云上校园”是基于 Vite、TypeScript 和 Three.js 的互动校园项目，包含校园三维浏览、角色漫游、建筑室内、校园 NPC、载具和小游戏。

本次交付由 ChatGPT 协助核对、测试、汇总和打包，保留工作区当前整合后的项目源码。文件级代码作者未逐项标注。

## 本次汇总范围

- 教学楼 P1、P3、P4 教室和大厅可步入。
- 图书馆一层与体育馆一层可步入，含导览、分区和室内设施。
- 两处校门增加入校安检通道、翼闸和门区路灯。
- 校园摆渡车、角色互动、宿舍午饭追捕和飞行小偷等玩法已接入。
- 当前源码与可部署构建均已收进交付包。

## 豆包内容

豆包已作为校园角色资源纳入项目，包含角色模型、外观和动作接入。它出现在可选角色、校园好友 NPC 和午饭玩法配送 NPC 中。主要文件包括 `src/mascot.ts`、`src/mascot-assets.ts`、`src/assets/characters/doubao.glb`、`src/campus-friends.ts` 和 `src/walk-scene.ts`。

## WorkBuddy 内容

WorkBuddy 玩法迁移已纳入当前主源码。卡丁车竞速相关实现位于 `src/kart-model.ts`、`src/kart-match.ts`、`src/kart-traffic-light.ts` 和 `src/kart-weapons.ts`。完整版裁判与火柴人足球通过 `src/legacy-games.ts` 接入。

另外，交付包保留了 `.wb_backup_20261225` 这份 WorkBuddy 历史快照，放在独立的参考目录中。该快照时间早于当前主源码，不参与运行或构建。当前源码是主版本。

## 验证结果

- `npm test` 通过 85 个测试文件、447 项测试。
- `npm run build` 类型检查与生产构建均通过。
- 构建仍有既存的分块体积提示，以及 `mascot-assets.ts` 同时被静态和动态导入的提示。这些提示未阻断构建。
- GitHub 仓库无需包含约 2.1 GB 的原始参考材料。若参考素材未随源码提供，两个只检查原始素材哈希的测试会自动跳过，其余项目测试照常运行。

## GitHub Pages 发布状态

项目已发布到公开仓库 `2678178623-ux/chaozhou-health-campus` 的 `main` 分支。

- 在线体验：<https://2678178623-ux.github.io/chaozhou-health-campus/>
- 自动发布：`.github/workflows/deploy-pages.yml` 已配置 GitHub Actions，测试、构建与部署全部通过。
- 线上核对：首页、`?walk=library`、`?walk=gym` 与 `dorm-027.html` 均已确认可访问。
- Vite 已按项目仓库子路径生成资源前缀，图片、音频、模型和独立宿舍页面都可由站点加载。

单独的源码整理包使用 `docs/source-package-readme.md` 作为入口说明，不包含已生成的 `dist` 或旧 WorkBuddy 快照。包内的 `开始上传到GitHub.cmd` 可双击运行，按提示推送到新建的空仓库。

## 交付包范围

交付包包含当前源码、运行所需静态资源、测试、脚本、文档、配置、最新 `dist` 构建，以及单独标注的 WorkBuddy 历史快照。解压后可用 `npm install` 安装依赖，再运行 `npm run dev` 预览或 `npm run build` 重建。

原始参考素材库、旧构建试验目录、`node_modules`、Git 内部目录和大型视频渲染输出未放入压缩包，以控制体积。项目源码和当前构建所需资源均已包含。
