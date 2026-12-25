# 项目当前状态

更新时间：2026 年 12 月 25 日

“广东潮州卫生健康职业学院·云上校园”当前主版本为仓库中的 Vite、TypeScript、Three.js 源码。项目包含校园模型、可步入室内、豆包角色、WorkBuddy 小游戏接入、测试和 GitHub Pages 工作流。

## 代码与构建

- 当前源码目录为 `src/`，网页静态资源为 `public/`。
- GitHub Actions 工作流位于 `.github/workflows/deploy-pages.yml`。
- 线上站点已发布：<https://2678178623-ux.github.io/chaozhou-health-campus/>。
- 公开源码仓库为 `2678178623-ux/chaozhou-health-campus`，默认分支为 `main`。
- GitHub Actions 测试、构建和 Pages 部署均已通过。首页、图书馆、体育馆和独立宿舍页均已检查可访问。
- 仓库公开前应核对素材授权。原始参考材料和本地核验日志不放入 GitHub 代码包。

## 验证

本地完整素材环境中，Vitest 85 个测试文件、447 项测试通过。GitHub 仓库未包含约 2.1 GB 的原始参考资料，因此两项只验证原始参考哈希的测试会跳过。生产构建通过。

历史分享链接和本地端口记录已不再作为当前发布地址。后续推送到 `main` 会再次触发 GitHub Actions。
