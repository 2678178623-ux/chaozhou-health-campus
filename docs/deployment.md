# 正式静态托管

使用 Cloudflare Pages Direct Upload，项目名 `chaozhou-health-campus`，生产分支 `main`。以 Cloudflare 实际返回的生产网址为准；仅创建本地配置并不表示已上线。

## 首次部署

```sh
npx wrangler login
npm run deploy:create
npm run deploy
```

如果账号内已经存在本项目，只运行 `npm run deploy`。如果同名项目属于其他用途，先为校园选择不同名称并同步修改 `wrangler.jsonc` 和 package.json 中两个部署命令，避免覆盖。

## 更新

```sh
npm test
npm run deploy
```

只上传构建产物 `dist`，包含网页、脚本、样式、照片与缓存规则；不上传参考原视频、源码或测试。Pages 托管完成后可关闭本机服务，网站由 Cloudflare 持续提供。自定义域名可在 Pages 项目中另行绑定。

`public/_headers` 对首页要求重新验证，对带内容哈希的构建资源使用长期缓存，照片缓存一小时。验证正式网址的首页和所有构建资源后，再在 `docs/public-share.md` 中登记实际网址。
