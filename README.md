# 信托行业公众号情报分析系统

基于 Playwright + AI 的信托行业公众号文章自动抓取与分析工具。

---

## 项目结构

```
.
├── crawler/
│   ├── login.js          # 扫码登录并保存登录态
│   └── crawl.js          # 抓取公众号文章列表与正文
├── ai/
│   └── index.js          # AI 分析模块（OpenAI 兼容接口）
├── config/
│   ├── ai.json           # AI 接口配置（API Key 等）
│   ├── companies.json    # 目标公众号配置
│   └── tags.txt          # 标签体系
├── prompts/
│   ├── 01_analyze_article.txt
│   ├── 02_analyze_batch.txt
│   └── 03_generate_report.txt
├── storage/
│   └── state.json        # Playwright 登录态（由 login.js 生成）
├── data/
│   ├── raw/              # 原始抓取数据
│   └── processed/        # AI 单篇分析结果
├── result/
│   └── report.txt        # 最终行业报告
├── main.js               # 完整流程入口
├── package.json
└── README.md
```

---

## 快速开始

### 1. 安装依赖

```bash
npm install
npx playwright install
```

### 2. 配置公众号

编辑 `config/companies.json`，填入各公众号的历史页面 `profileUrl`（即 `mp.weixin.qq.com/mp/profile_ext?action=home&__biz=xxxxx`）：

```json
[
  {
    "name": "国投泰康信托",
    "profileUrl": "https://mp.weixin.qq.com/mp/profile_ext?action=home&__biz=xxxxx"
  }
]
```

> 抓取基于公众号运营后台登录态（`storage/state.json`），需先执行 `npm run login` 扫码登录。

### 3. 配置 AI

编辑 `config/ai.json`，填入你的 AI 接口信息：

```json
{
  "baseUrl": "https://api.openai.com/v1",
  "apiKey": "sk-xxxxxxxx",
  "model": "gpt-4o-mini"
}
```

> `config/ai.json` 已加入 `.gitignore`，不会被提交到 Git。

也可以通过环境变量覆盖（优先级更高）：

```bash
# Windows PowerShell
$env:AI_BASE_URL="https://api.openai.com/v1"
$env:AI_API_KEY="sk-xxxxxxxx"
$env:AI_MODEL="gpt-4o-mini"
```

### 4. 登录

```bash
npm run login
```

浏览器会打开微信公众号平台，扫码登录后登录态自动保存到 `storage/state.json`。

### 5. 运行完整流程

```bash
npm start
```

执行顺序：
1. 抓取公众号文章 → `data/raw/`
2. AI 单篇分析 → `data/processed/`
3. AI 批量分析
4. 生成行业报告 → `result/report.txt`

---

## 单独运行子任务

| 命令 | 说明 |
|------|------|
| `npm run login` | 扫码登录 |
| `npm run crawl` | 仅抓取文章 |
| `npm start` | 完整流程 |

---

## 注意事项

- 若使用 `profileUrl` 抓取，首次运行需先执行 `npm run login` 获取登录态；若使用搜狗搜索（默认），则无需登录
- `headless` 固定为 `false`，以降低反爬风险
- 单次抓取默认限制为每个公众号 **5 篇文章**
- 抓取过程包含随机延迟和鼠标移动模拟，请避免高频运行
- 若出现验证码或访问受限，`crawl.js` 会自动中断并提示

---

## 技术栈

- **Node.js** >= 18
- **Playwright** — 浏览器自动化
- **OpenAI 兼容 API** — AI 结构化分析与报告生成
