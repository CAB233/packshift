# 贴纸工坊（sticker-convert）

Telegram 贴纸包下载与转换工具，基于浏览器端 `ffmpeg.wasm` 。

## 本地开发

前置要求：Node.js 与 `nub` 包管理器。

```bash
# 安装依赖
nub install

# 启动本地开发服务器
nub run dev

# 代码检查、格式化与生产构建
nub run lint
nub run format
nub run build
```

## 部署到 Cloudflare Workers

```bash
# 登录 Cloudflare（CI 环境可改为设置 CLOUDFLARE_API_TOKEN）
npx cf auth login

# 正式部署
nub run deploy
```
