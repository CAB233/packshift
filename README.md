# PackShift

Telegram 贴纸包下载与转换工具，基于浏览器端 `ffmpeg.wasm`。

## 本地开发

前置要求：Node.js 与 `nub` 包管理器。

```bash
# 安装依赖
nub install

# 复制 Cloudflare 配置文件（按需修改 Worker 名称、域名等配置）
cp cloudflare.config.ts.example cloudflare.config.ts

# 启动本地开发服务器
nub run dev

# 代码检查、格式化与生产构建
nub run lint
nub run format
nub run build
```

## 部署到 Cloudflare Workers

部署前请先从 `cloudflare.config.ts.example` 复制并按需配置 `cloudflare.config.ts`

```bash
# 登录 Cloudflare（CI 环境可改为设置 CLOUDFLARE_API_TOKEN）
npx cf auth login

# 正式部署
nub run deploy
```
