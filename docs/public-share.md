# GitHub Pages 发布状态

当前项目通过 GitHub Actions 发布静态站点。仓库为 [2678178623-ux/chaozhou-health-campus](https://github.com/2678178623-ux/chaozhou-health-campus)。

预计站点地址为 [云上校园 GitHub Pages](https://2678178623-ux.github.io/chaozhou-health-campus/)。首次发布完成时间取决于仓库 Pages 设置和 GitHub Actions 工作流状态。请在仓库的 Actions 页面确认构建与部署均成功。

发布工作流位于 `.github/workflows/deploy-pages.yml`，在 `main` 分支更新时运行测试和生产构建，然后部署 `dist/`。本项目不依赖 Cloudflare 临时隧道或本机常驻服务器。
