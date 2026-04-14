const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

// ==================== 配置 ====================

const STORAGE_STATE_PATH = path.join(__dirname, '..', 'storage', 'state.json');
const RAW_DATA_DIR = path.join(__dirname, '..', 'data', 'raw');

// 目标公众号配置
const COMPANIES_CONFIG_PATH = path.join(__dirname, '..', 'config', 'companies.json');

function loadCompanies() {
  if (!fs.existsSync(COMPANIES_CONFIG_PATH)) {
    log(`未找到配置文件: ${COMPANIES_CONFIG_PATH}`);
    return [];
  }
  try {
    const data = fs.readFileSync(COMPANIES_CONFIG_PATH, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    log(`读取配置文件失败: ${err.message}`);
    return [];
  }
}

const COMPANIES = loadCompanies();

// ==================== 工具函数 ====================

function log(msg) {
  const now = new Date().toLocaleString();
  console.log(`[${now}] ${msg}`);
}

function randomDelay(min = 2000, max = 8000) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function simulateMouseMove(page) {
  try {
    const box = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight
    }));
    const x = Math.floor(Math.random() * box.width * 0.8) + box.width * 0.1;
    const y = Math.floor(Math.random() * box.height * 0.8) + box.height * 0.1;
    await page.mouse.move(x, y);
  } catch (err) {
    // ignore
  }
}

async function simulateScroll(page) {
  await page.evaluate(() => {
    window.scrollBy(0, window.innerHeight * (0.5 + Math.random() * 0.5));
  });
  await randomDelay(800, 2000);
}

function cleanContent(html) {
  if (!html) return '';
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n');
}

function saveRawData(company, articles) {
  if (!fs.existsSync(RAW_DATA_DIR)) {
    fs.mkdirSync(RAW_DATA_DIR, { recursive: true });
  }
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${company.name}_${timestamp}.json`;
  const filepath = path.join(RAW_DATA_DIR, filename);
  fs.writeFileSync(filepath, JSON.stringify({ company: company.name, articles }, null, 2), 'utf-8');
  log(`已保存原始数据: ${filepath}，共 ${articles.length} 篇文章`);
  return filepath;
}

// ==================== 页面检测 ====================

async function checkLoginValid(page) {
  const url = page.url();
  if (url.includes('login') || url.includes('cgi-bin/loginpage')) {
    return false;
  }
  return true;
}

async function checkCaptcha(page) {
  const bodyText = await page.evaluate(() => document.body.innerText).catch(() => '');
  const keywords = ['验证码', '安全验证', '访问过于频繁', '请输入验证码'];
  return keywords.some(k => bodyText.includes(k));
}

async function safeGoto(page, url, options = {}) {
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000, ...options });
    await randomDelay(2000, 4000);
    if (!(await checkLoginValid(page))) {
      throw new Error('登录态已失效，请重新运行 login.js 扫码登录');
    }
    if (await checkCaptcha(page)) {
      throw new Error('页面出现验证码/安全验证，请人工处理后重试');
    }
    return res;
  } catch (err) {
    throw new Error(`页面加载失败: ${url}，原因: ${err.message}`);
  }
}

// ==================== 文章列表提取 ====================

async function extractArticlesFromHistoryPage(page) {
  // 方式1：尝试从页面 JS 变量 msgList 中提取
  const msgListArticles = await page.evaluate(() => {
    try {
      if (typeof window.msgList !== 'undefined' && window.msgList && window.msgList.list) {
        const list = window.msgList.list;
        const results = [];
        for (const item of list) {
          const info = item.comm_msg_info;
          const app = item.app_msg_ext_info || {};
          // type 49 为图文消息
          if (app.title && app.content_url) {
            results.push({
              title: app.title,
              url: app.content_url.replace(/&amp;/g, '&'),
              publish_time: info.datetime ? new Date(info.datetime * 1000).toISOString() : '',
              author: app.author || ''
            });
          }
          // 处理多图文（子消息）
          if (app.multi_app_msg_item_list) {
            for (const sub of app.multi_app_msg_item_list) {
              if (sub.title && sub.content_url) {
                results.push({
                  title: sub.title,
                  url: sub.content_url.replace(/&amp;/g, '&'),
                  publish_time: info.datetime ? new Date(info.datetime * 1000).toISOString() : '',
                  author: sub.author || ''
                });
              }
            }
          }
        }
        return results;
      }
    } catch (e) {}
    return [];
  });

  if (msgListArticles.length > 0) {
    log(`通过 msgList 提取到 ${msgListArticles.length} 篇文章`);
    return msgListArticles;
  }

  // 方式2：通过 DOM 选择器提取
  const domArticles = await page.evaluate(() => {
    const results = [];
    // 常见选择器组合
    const selectors = [
      '.weui_media_box',
      '.profile_info li',
      '#history_page li',
      '.msg_list li',
      '.rich_media_list li'
    ];
    for (const sel of selectors) {
      const items = document.querySelectorAll(sel);
      if (items.length === 0) continue;
      items.forEach(el => {
        const linkEl = el.querySelector('a[href*="mp.weixin.qq.com/s"]') || el.querySelector('h3 a') || el.querySelector('a');
        const titleEl = el.querySelector('.weui_media_title') || el.querySelector('h3') || el.querySelector('.title');
        const timeEl = el.querySelector('.weui_media_extra_info') || el.querySelector('.time') || el.querySelector('.date');
        if (linkEl && titleEl) {
          results.push({
            title: titleEl.innerText.trim(),
            url: linkEl.href,
            publish_time: timeEl ? timeEl.innerText.trim() : '',
            author: ''
          });
        }
      });
      if (results.length > 0) break;
    }
    return results;
  });

  log(`通过 DOM 提取到 ${domArticles.length} 篇文章`);
  return domArticles;
}

// ==================== 文章正文提取 ====================

async function extractArticleContent(page, url) {
  await safeGoto(page, url, { waitUntil: 'networkidle' });
  await simulateMouseMove(page);

  // 等待正文容器
  try {
    await page.waitForSelector('#js_content', { timeout: 10000 });
  } catch (err) {
    log(`文章页未找到正文容器: ${url}`);
    // 尝试获取整个 body 文本作为备选
    const bodyText = await page.evaluate(() => document.body.innerText).catch(() => '');
    return bodyText;
  }

  const html = await page.$eval('#js_content', el => el.innerHTML).catch(() => '');
  return cleanContent(html);
}

// ==================== 核心抓取逻辑 ====================

// 微信内置浏览器 UA（iPhone 示例）
const WECHAT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.38(0x1800262a) NetType/WIFI Language/zh_CN';

async function crawlByProfile(browser, company, maxArticles = 5) {
  log(`通过 profile_ext 抓取: ${company.name}`);
  const context = await browser.newContext({
    userAgent: WECHAT_UA,
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    storageState: fs.existsSync(STORAGE_STATE_PATH) ? STORAGE_STATE_PATH : undefined
  });
  const page = await context.newPage();

  try {
    await safeGoto(page, company.profileUrl, { waitUntil: 'networkidle' });
    await simulateMouseMove(page);

    // 滚动加载更多文章（最多滚动 5 次）
    let previousCount = 0;
    let scrollAttempts = 0;
    const maxScrolls = 5;

    while (scrollAttempts < maxScrolls) {
      await simulateScroll(page);
      const currentArticles = await extractArticlesFromHistoryPage(page);
      if (currentArticles.length >= maxArticles || currentArticles.length === previousCount) {
        break;
      }
      previousCount = currentArticles.length;
      scrollAttempts++;
    }

    let articles = await extractArticlesFromHistoryPage(page);
    if (articles.length === 0) {
      log(`未提取到任何文章: ${company.name}`);
      await context.close();
      return { company: company.name, articles: [], filepath: null };
    }

    articles = articles.slice(0, maxArticles);
    log(`准备抓取 ${articles.length} 篇文章详情: ${company.name}`);

    const enrichedArticles = [];
    for (let i = 0; i < articles.length; i++) {
      const art = articles[i];
      log(`[${i + 1}/${articles.length}] 抓取正文: ${art.title}`);
      try {
        const content = await extractArticleContent(page, art.url);
        enrichedArticles.push({
          company: company.name,
          title: art.title,
          content,
          publish_time: art.publish_time,
          author: art.author || '',
          url: art.url
        });
        await randomDelay(2000, 5000);
      } catch (err) {
        log(`抓取正文失败 [${art.title}]: ${err.message}`);
        enrichedArticles.push({
          company: company.name,
          title: art.title,
          content: '',
          publish_time: art.publish_time,
          author: art.author || '',
          url: art.url,
          error: err.message
        });
      }
    }

    const filepath = saveRawData(company, enrichedArticles);
    await context.close();
    return { company: company.name, articles: enrichedArticles, filepath };
  } catch (err) {
    log(`通过 profile_ext 抓取失败 [${company.name}]: ${err.message}`);
    await context.close();
    return { company: company.name, articles: [], filepath: null, error: err.message };
  }
}

async function crawlCompany(browser, company, maxArticles = 5) {
  if (!company.profileUrl) {
    log(`跳过 ${company.name}，未配置 profileUrl`);
    return { company: company.name, articles: [], filepath: null };
  }
  return await crawlByProfile(browser, company, maxArticles);
}

// ==================== 主入口 ====================

async function main() {
  const activeCompanies = COMPANIES;
  if (activeCompanies.length === 0) {
    console.log('========================================');
    console.log('请在 config/companies.json 中配置目标公众号');
    console.log('========================================');
    return;
  }

  const browser = await chromium.launch({ headless: false });
  const results = [];

  for (const company of activeCompanies) {
    const res = await crawlCompany(browser, company, 5);
    results.push(res);
    await randomDelay(3000, 8000);
  }

  await browser.close();

  log('全部抓取完成');
  for (const r of results) {
    const status = r.error ? `失败 (${r.error})` : `成功 (${r.articles.length} 篇)`;
    log(`  - ${r.company}: ${status}`);
  }
}

// 支持直接运行或作为模块引入
if (require.main === module) {
  main().catch(err => {
    console.error('程序异常退出:', err);
    process.exit(1);
  });
}

module.exports = { crawlCompany, main, COMPANIES };
