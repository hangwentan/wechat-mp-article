# 项目名称：信托行业公众号情报分析系统（Trust Intelligence System）

---

## 🎯 项目目标

构建一个基于 AI 的行业情报系统，实现：

1. 自动抓取指定信托公司公众号文章
2. 提取文章正文内容
3. 使用 AI 进行结构化分析
4. 输出行业趋势分析报告

---

## 🧩 当前阶段（第二阶段）

已完成：

* AI分析（Prompt Skill）
* 批处理流程

正在开发：

* Playwright 登录态抓取公众号历史文章

---

## 📌 核心需求

### 1️⃣ 指定公众号抓取（重点）

目标公司：

* 国投泰康信托
* 中国外贸信托
* 西藏信托
* 金谷信托

要求：

* 使用 Playwright
* 使用 storageState 复用登录态
* 自动访问公众号历史页面（profile_ext）
* 滚动加载文章列表
* 获取文章标题 + URL + 发布时间

---

### 2️⃣ 文章正文抓取

要求：

* 进入文章详情页
* 提取：

  * 标题
  * 正文（#js_content）
  * 发布时间
  * 作者（如有）

---

### 3️⃣ AI分析（已存在）

使用 prompts：

* prompts/01_analyze_article.txt
* prompts/02_analyze_batch.txt
* prompts/03_generate_report.txt

要求：

* 单篇文章 → JSON结构化
* 多篇文章 → 行业分析
* 输出行业报告

---

## 🏗️ 项目结构

```
project/
  crawler/
    login.js          # 登录态获取
    crawl.js          # 抓取公众号文章

  prompts/
    01_analyze_article.txt
    02_analyze_batch.txt
    03_generate_report.txt

  storage/
    state.json        # 登录态

  data/
    raw/              # 原始文章
    processed/        # AI分析结果

  result/
    report.txt        # 最终报告

  main.js             # 主流程入口
```

---

## 🔐 登录态管理

使用 Playwright：

* 首次运行 login.js 手动扫码登录
* 保存 storage/state.json
* 后续所有抓取复用该状态

要求：

* 检测登录失效（跳转登录页）
* 自动提示重新登录

---

## 🧠 抓取逻辑

### Step 1：进入公众号历史页

URL格式：

https://mp.weixin.qq.com/mp/profile_ext?action=home&__biz=xxxx

---

### Step 2：滚动加载

* 模拟用户滚动
* 分页加载文章

---

### Step 3：提取文章列表

字段：

* title
* url
* publish_time

---

### Step 4：抓正文

进入文章页：

* 提取 #js_content
* 清洗文本（去广告、去空行）

---

## ⚠️ 反爬策略（必须遵守）

* headless: false
* 随机延迟（2~8秒）
* 模拟鼠标移动 + 滚动
* 单次抓取 ≤ 5 篇 / 公众号
* 避免高频访问

---

## 🧪 错误处理

必须处理：

* 页面加载失败
* 验证码出现（暂停处理）
* 内容为空
* JSON解析失败

---

## 📊 数据输出格式

单篇文章：

```json
{
  "company": "",
  "title": "",
  "content": "",
  "publish_time": ""
}
```

---

AI分析输出：

```json
{
  "company": "",
  "event": "",
  "category": "",
  "keywords": [],
  "sentiment": "",
  "importance": ""
}
```

---

## 🚀 主流程（main.js）

执行顺序：

1. 抓取公众号文章
2. 保存到 data/raw
3. 调用 AI 分析
4. 保存 data/processed
5. 批量分析
6. 生成 report.txt

---

## 🧱 开发规范

* 使用 Node.js
* 使用 Playwright
* 模块化设计（crawler / ai / pipeline）
* 所有函数必须有错误处理
* 日志必须清晰（console.log）

---

## 🔄 后续扩展（不要现在实现）

* 多公众号自动调度
* 数据库存储（MySQL）
* Web展示界面
* 定时任务（cron）

---

## 🧠 Claude Code 指令建议

你可以这样让 Claude 帮你开发：

* “实现 crawl.js 抓取公众号文章列表”
* “补充正文抓取逻辑”
* “实现登录态失效检测”
* “优化反爬策略”
* “实现AI批处理流程”

---

## 🎯 最终目标

实现一个可以：

👉 自动监控信托行业公众号
👉 自动分析内容
👉 自动输出行业报告

的 AI 情报系统

---
