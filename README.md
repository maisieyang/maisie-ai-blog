# Maisie's Notes

一手 AI 信息、构建与思考 | First-hand AI insights, building & reflections.

基于 **AstroPaper** 打造的极简中英双语个人博客，以 **飞书知识库（Wiki）** 作为唯一写作源，通过自动化流水线同步文章、下载本地图片、增量 AI 翻译英文版，并托管在 **腾讯云 EdgeOne Pages** 实现国内与海外极速直连。

## 架构概览

```
飞书知识库 (Maisie AI Blog)
   │  唯一写作源 (SSOT) + 国内圈子直接阅读
   ▼  npm run sync:feishu (scripts/sync-feishu.mjs)
src/content/posts/zh/*.md + public/images/feishu/*
   │  增量 AI 翻译 (Gemini / OpenAI)
   ▼  npm run translate:en (scripts/translate-en.mjs)
src/content/posts/en/*.md + exports/substack/*.md
   │  GitHub Actions 自动推送 → EdgeOne Pages 自动构建
   ▼
中英双语独立博客 (/ 中文版 & /en/ English Edition)
```

## 常用命令

> 需要 Node.js >= 22.23.4（推荐使用 Node 24/25）。

```bash
# 1. 从飞书知识库拉取最新文章与图片
npm run sync:feishu

# 2. 增量翻译新增/修改的中文文章为英文版（并导出 Substack 稿件）
npm run translate:en

# 3. 一键同步 + 翻译
npm run sync:all

# 4. 本地开发预览
npm run dev

# 5. 构建静态站 + Pagefind 全文搜索索引
npm run build
```

## 写作约定（飞书知识库）

- **自动归类标签**：在飞书知识库建文件夹（如 `Agent`、`模型实测`、`产品思考`），放进去的文章会自动继承文件夹名作为标签。
- **草稿不发布**：文章标题以 `_` 或 `[草稿]` / `[Draft]` 开头时，同步脚本会自动跳过，不会发布到公开网站。
- **飞书默认首页**：飞书自动生成的模板「首页」提示语不会干扰正文；正式写文章直接新建子文档即可。
- **图片无损本地化**：飞书文档内的图片会自动下载到 `public/images/feishu/`，国内与海外读者均不会裂图。

## GitHub Actions + 腾讯云 EdgeOne Pages 部署

### 1. 配置 GitHub Secrets
在 GitHub 仓库的 `Settings → Secrets and variables → Actions` 中添加：
- `FEISHU_APP_ID`
- `FEISHU_APP_SECRET`
- `FEISHU_SPACE_ID`
- `GEMINI_API_KEY`（或 `OPENAI_API_KEY`，用于自动增量翻译英文版）

### 2. 接入腾讯云 EdgeOne Pages（免费版）
1. 登录腾讯云 EdgeOne Pages 控制台，点击 **创建项目** 并关联本 GitHub 仓库。
2. 构建配置：
   - **构建命令**：`npm run build`
   - **输出目录**：`dist`
   - **Node 版本**：`24`（或 `>= 22.23.4`）
3. 绑定自定义域名（可选），完成后每次飞书定时/手动同步推送到 GitHub，EdgeOne Pages 会自动构建并全球生效。
