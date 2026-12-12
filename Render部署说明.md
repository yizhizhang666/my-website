# 在 Render 运行视频提取服务

GitHub Pages 保留静态演示。Render 同时运行前端和 Node.js 解析后端，部署后将 Render 的 HTTPS 地址发给同事。

## 创建服务

1. 完成 Render 邮箱验证。
2. 新建 **Web Service**，选择 GitHub 仓库 `yizhizhang666/my-website`，分支 `main`。
3. Runtime 选择 **Node**，Root Directory 留空。
4. Build Command：`npm ci --include=dev && npm run build:server`。
5. Start Command：`npm start`。
6. Health Check Path：`/healthz`。
7. 在 Environment 中填写下面的变量。部署方案也已保存在根目录 `render.yaml`，可以通过 Blueprint 导入。

| 环境变量 | 填写内容 |
| --- | --- |
| `NODE_VERSION` | `24` |
| `XJJUHE_VIDEO_API_KEY` | 你在接口服务商处获取的密钥 |
| `XJJUHE_VIDEO_BASE_URL` | `https://xjjuhe.site/v1` |

密钥只填写在 Render 的环境变量表单中，不提交到 GitHub，也不加 `VITE_` 前缀。不要上传本地 `.env.local` 或 `去水印密钥.local.txt`。

## 使用说明

- 部署状态为 Live 后，访问平台给出的 HTTPS 地址。
- `/healthz` 仅检查服务是否在运行，不调用解析接口，不代表密钥或实际视频解析已验证。
- 真实解析由你手动测试；示例不调用接口。
- 历史记录保存在各自浏览器，最多 50 条，不会在同事之间同步。
- 当前限时媒体记录保存在单个服务进程中。保持单实例；服务重启后已有媒体链接失效，历史中的原始链接仍可重新提取。
- 免费实例是否可用、休眠、资源与流量限制，以 Render 创建页面的当前说明为准。正式使用可按需要选择常驻实例，付费操作由账号所有者确认。
- 视频下载经过服务转发，会消耗云托管流量和接口账户额度；当前未提供同事专属账号系统。

## 本机运行正式版本

```powershell
npm run build:server
npm start
```

默认端口为 `10000`，平台提供 `PORT` 时自动采用该端口。正式服务只提供 `dist` 中的网页资源以及解析接口，不对外提供源代码和密钥文件。
