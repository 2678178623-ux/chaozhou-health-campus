# GitHub Pages 发布准备

项目已添加 GitHub Actions 工作流。工作流会在 `main` 分支有更新时运行测试、构建网站并发布到 GitHub Pages，也可在 Actions 页面手动启动。

## 当前项目状态

当前仓库 `2678178623-ux/chaozhou-health-campus` 已启用 GitHub Actions 发布来源，站点已上线：<https://2678178623-ux.github.io/chaozhou-health-campus/>。最近一次工作流的测试、构建与部署均成功。下面的准备步骤适用于将源码发布到新的仓库或另一个账号。

## 发布前准备

1. 登录 GitHub，创建一个新仓库。建议使用简短英文名，例如 `chaozhou-health-campus`。
2. 将当前项目源码推送到仓库的 `main` 分支。`node_modules`、`.git`、大体积原始参考素材、历史构建和渲染输出不需要上传。`.gitignore` 已排除这些目录。发布工作流会在 GitHub 上重新安装依赖并构建 `dist`。
3. 检查照片、校徽、音乐、模型和其他素材是否允许公开。公开仓库中的文件都能被访问。
4. 打开仓库的 Settings → Pages，将 Build and deployment 的来源设为 GitHub Actions。
5. 查看 Actions 页面。构建与发布成功后，页面会显示站点地址。

源码包根目录还附有 `开始上传到GitHub.cmd`。双击后可按提示输入空仓库的 HTTPS 地址并推送当前源码，不用在网页上逐个拖拽子目录。这个方式需要电脑已安装 Git for Windows，并能通过浏览器完成 GitHub 登录。

## 站点地址

普通项目仓库通常使用 `https://你的用户名.github.io/仓库名/`。如果仓库名是 `你的用户名.github.io`，站点地址通常是 `https://你的用户名.github.io/`。

Vite 配置会在 GitHub Actions 中按仓库名设置资源前缀。本地开发和本地预览仍使用根路径。已处理项目图片、音频、独立宿舍页面以及 Vite 导出的模型和小游戏资源路径。

## 需要提供的信息

当前仓库为 `2678178623-ux/chaozhou-health-campus`。本机上传需要 Git for Windows 与 Git Credential Manager。无需在项目中保存 API 密钥或其他部署密钥。

## 发布后核对

- 首页能打开，控制台没有资源 404。
- 试试 `?walk=library`、`?walk=gym` 和 `?walk=teaching-p1`。
- 进入宿舍 027 页面，确认 iframe 页面可加载。
- 查看模型、照片、音频和 WorkBuddy 小游戏资源。
- 确认 Actions workflow 里的测试、构建和部署步骤均通过。
