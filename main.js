const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { crawlCompany } = require('./crawler/crawl');
const { analyzeArticle, analyzeBatch, generateReport } = require('./ai');

// ==================== 路径配置 ====================

const STORAGE_STATE_PATH = path.join(__dirname, 'storage', 'state.json');
const RAW_DIR = path.join(__dirname, 'data', 'raw');
const PROCESSED_DIR = path.join(__dirname, 'data', 'processed');
const RESULT_DIR = path.join(__dirname, 'result');
const REPORT_PATH = path.join(RESULT_DIR, 'report.txt');
const COMPANIES_CONFIG_PATH = path.join(__dirname, 'config', 'companies.json');

// ==================== 工具函数 ====================

function log(msg) {
  const now = new Date().toLocaleString();
  console.log(`[${now}] [Main] ${msg}`);
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadCompanies() {
  if (!fs.existsSync(COMPANIES_CONFIG_PATH)) {
    throw new Error(`配置文件不存在: ${COMPANIES_CONFIG_PATH}`);
  }
  const data = fs.readFileSync(COMPANIES_CONFIG_PATH, 'utf-8');
  return JSON.parse(data).filter(c => c.profileUrl);
}

function getLatestRawFile(companyName) {
  if (!fs.existsSync(RAW_DIR)) return null;
  const files = fs.readdirSync(RAW_DIR)
    .filter(f => f.startsWith(companyName) && f.endsWith('.json'))
    .map(f => ({
      name: f,
      path: path.join(RAW_DIR, f),
      mtime: fs.statSync(path.join(RAW_DIR, f)).mtime.getTime()
    }))
    .sort((a, b) => b.mtime - a.mtime);
  return files.length > 0 ? files[0].path : null;
}

// ==================== 核心流程 ====================

async function runCrawl() {
  log('========== 步骤 1: 抓取公众号文章 ==========');

  if (!fs.existsSync(STORAGE_STATE_PATH)) {
    throw new Error('登录态文件不存在，请先运行: npm run login');
  }

  const companies = loadCompanies();
  if (companies.length === 0) {
    throw new Error('没有配置有效的公众号 profileUrl，请检查 config/companies.json');
  }

  const browser = await chromium.launch({ headless: false });
  const results = [];

  for (const company of companies) {
    try {
      const res = await crawlCompany(browser, company, 5);
      results.push(res);
    } catch (err) {
      log(`抓取失败 [${company.name}]: ${err.message}`);
      results.push({ company: company.name, articles: [], filepath: null, error: err.message });
    }
    // 公众号之间休息一下
    const delay = Math.floor(Math.random() * 5000) + 3000;
    await new Promise(r => setTimeout(r, delay));
  }

  await browser.close();
  log('抓取阶段结束');
  return results;
}

async function runAnalyze() {
  log('========== 步骤 2: AI 单篇文章分析 ==========');
  ensureDir(PROCESSED_DIR);

  const companies = loadCompanies();
  const allProcessed = [];

  for (const company of companies) {
    const rawFile = getLatestRawFile(company.name);
    if (!rawFile) {
      log(`未找到 ${company.name} 的原始数据，跳过分析`);
      continue;
    }

    log(`读取原始数据: ${rawFile}`);
    const rawData = JSON.parse(fs.readFileSync(rawFile, 'utf-8'));
    const articles = rawData.articles || [];

    const processedArticles = [];
    for (let i = 0; i < articles.length; i++) {
      const art = articles[i];
      log(`[${i + 1}/${articles.length}] 分析文章: ${art.title}`);
      try {
        const result = await analyzeArticle(art);
        processedArticles.push(result);
      } catch (err) {
        log(`分析失败 [${art.title}]: ${err.message}`);
        processedArticles.push({
          company: art.company,
          title: art.title,
          event: '分析失败',
          category: '其他',
          keywords: [],
          sentiment: '中性',
          importance: '低',
          error: err.message
        });
      }
      // 控制请求频率
      await new Promise(r => setTimeout(r, 1000));
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outPath = path.join(PROCESSED_DIR, `${company.name}_${timestamp}.json`);
    fs.writeFileSync(outPath, JSON.stringify({ company: company.name, analyses: processedArticles }, null, 2), 'utf-8');
    log(`已保存分析结果: ${outPath}`);

    allProcessed.push(...processedArticles);
  }

  log('单篇分析阶段结束');
  return allProcessed;
}

async function runBatchAnalysis(allProcessed) {
  log('========== 步骤 3: AI 批量分析 ==========');
  if (allProcessed.length === 0) {
    log('没有可分析的数据，跳过批量分析');
    return '';
  }

  try {
    const result = await analyzeBatch(allProcessed);
    log('批量分析完成');
    return result;
  } catch (err) {
    log(`批量分析失败: ${err.message}`);
    return '';
  }
}

async function runGenerateReport(batchAnalysis) {
  log('========== 步骤 4: 生成行业报告 ==========');
  if (!batchAnalysis) {
    log('没有批量分析结果，跳过报告生成');
    return;
  }

  try {
    const report = await generateReport(batchAnalysis);
    ensureDir(RESULT_DIR);
    fs.writeFileSync(REPORT_PATH, report, 'utf-8');
    log(`报告已保存: ${REPORT_PATH}`);
  } catch (err) {
    log(`报告生成失败: ${err.message}`);
  }
}

// ==================== 主入口 ====================

async function main() {
  try {
    await runCrawl();
    const allProcessed = await runAnalyze();
    const batchAnalysis = await runBatchAnalysis(allProcessed);
    await runGenerateReport(batchAnalysis);
    log('========== 全部流程执行完毕 ==========');
  } catch (err) {
    log(`流程异常退出: ${err.message}`);
    console.error(err);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main };
