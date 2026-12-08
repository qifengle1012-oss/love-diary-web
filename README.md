# 恋爱日记（网页版 · 两人共用）

把原本只在本机（迷你 App）的「恋爱日记」升级成两人能一起用的网页版：
小枫和小茵各自打开同一个链接，写进同一本日记、看到对方的更新。

## 现状与方案

- 网页版 = 纯静态页面（`index.html` + `style.css` + `app.js` + `config.js`），零构建、零依赖，
  直接托管在 GitHub Pages。
- 数据存 Supabase 云数据库，两人共用。
- **同步方案：链接即钥匙（capability URL）**。每本日记一个随机 UUID，
  链接形如 `https://<用户名>.github.io/love-diary/#d=<UUID>`。
  知道这个 UUID 才能读写这本日记；UUID 是 128 位随机数、无法枚举，
  所以「把链接发给 TA」就是「把钥匙交给 TA」，无需注册登录。
- 未配置 Supabase 时，网页版自动退回「仅本机」模式（数据存浏览器本地，功能照常），
  所以代码可以先部署上去、随时能用，等 Supabase 建好再打开云同步。

## 部署步骤

### 1. 建 Supabase 项目（当前卡在这：用户账号还没有 organization）

1. 登录 Supabase → New project（需要先有一个 organization）。
2. 建好后进 **Settings → API**，记下两样：
   - **Project URL**（形如 `https://xxxx.supabase.co`）
   - **anon / public key**（可以公开）
3. 打开 **SQL Editor**，把 `supabase.sql` 整段粘贴运行一次（建表 + 权限 + 实时）。

### 2. 填配置

编辑 `config.js`：

```js
window.DIARY_CONFIG = {
  supabaseUrl: 'https://xxxx.supabase.co',   // 换成你的
  anonKey: 'eyJhbGciOi...',                  // 换成你的 anon key
};
```

### 3. 部署到 GitHub Pages

1. 新建一个公开仓库（GitHub Pages 免费版只支持公开仓库；仓库里只有前端代码，
   不含任何日记内容，数据都在 Supabase，所以公开没有泄露风险）。
2. 把本目录里这 5 个文件推上去：
   `index.html`、`style.css`、`app.js`、`config.js`、`supabase.sql`（README 可选）。
3. 仓库 **Settings → Pages → Source 选 main 分支根目录**，保存。
4. 等一两分钟，访问 `https://<用户名>.github.io/<仓库名>/`。

### 4. 开始用

1. 第一次打开（链接里没有 `#d=`）：填你俩的名字和在一起的日子 → 点「开始记录」，
   会自动生成这本日记的专属链接。
2. 主页点「复制邀请链接」，发给 TA。
3. TA 打开链接，就能看到并写进同一本日记；有网络时会自动刷新看到对方新写的。

## 从旧版（迷你 App）迁移已有日记

旧版数据存在本机 `localStorage` 里，网页版读不到（不同域名）。迁移方法：

1. 旧版迷你 App 里（或网页版设置页）点「导出备份」，复制 JSON。
2. 网页版 **设置 → 从旧版导入**，粘贴 JSON，会逐条传上云端。

> 提示：旧版迷你 App 目前还没有「导出」按钮，需要的话我给它补一个。

## 待办 / 卡点

- [ ] 用户在 Supabase 建 organization，然后建项目、拿 URL + anon key、跑 SQL。
- [ ] 填 `config.js`，推代码到 GitHub，开 Pages。
- [ ] （可选）旧版迷你 App 加「导出备份」按钮，方便把已记的日记搬过来。

## 文件说明

| 文件 | 作用 |
| --- | --- |
| `index.html` | 页面骨架 |
| `style.css` | 样式（沿用迷你 App 视觉，适配深色模式） |
| `config.js` | Supabase 地址与密钥（唯一需要改的配置） |
| `app.js` | 全部逻辑：本地/云端两套存储、渲染、同步 |
| `supabase.sql` | 建表 + RLS 权限 + 实时同步（在 Supabase 里跑一次） |
