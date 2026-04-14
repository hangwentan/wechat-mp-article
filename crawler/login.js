const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const STORAGE_STATE_PATH = path.join(__dirname, '..', 'storage', 'state.json');

function log(msg) {
  const now = new Date().toLocaleString();
  console.log(`[${now}] ${msg}`);
}

async function ensureDir(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function waitForLogin(page, timeout = 120000) {
  const startTime = Date.now();
  const successPatterns = [
    '/cgi-bin/home',
    '/cgi-bin/settingpage',
    '/cgi-bin/bizlogin?action=validate'
  ];

  log('等待扫码登录...');

  // 先等待进入扫码登录页，避免初始页面被误判为登录成功
  try {
    await page.waitForURL(/mp\.weixin\.qq\.com.*\/cgi-bin\/loginpage/, { timeout: 15000 });
    log('已打开扫码登录页面，请在浏览器中使用微信扫码');
  } catch (err) {
    log('未在 15 秒内检测到标准登录页，继续轮询...');
  }

  while (Date.now() - startTime < timeout) {
    const url = page.url();

    // 检测到登录成功后的后台页面
    if (successPatterns.some(p => url.includes(p))) {
      log('登录成功');
      return true;
    }

    await page.waitForTimeout(2000);
  }

  throw new Error('登录超时，请重新运行 login.js 扫码登录');
}

async function main() {
  await ensureDir(STORAGE_STATE_PATH);

  log('启动浏览器，准备登录微信公众号平台...');
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    // 访问公众号平台登录页
    await page.goto('https://mp.weixin.qq.com/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });

    // 等待二维码加载（默认会自动跳转到登录页并展示二维码）
    await page.waitForTimeout(3000);

    const url = page.url();
    if (url.includes('/cgi-bin/loginpage')) {
      log('已打开扫码登录页面，请在浏览器中使用微信扫码');
    } else {
      log('页面已加载，请根据提示完成登录');
    }

    // 等待登录成功
    await waitForLogin(page, 120000);

    // 保存登录态
    await context.storageState({ path: STORAGE_STATE_PATH });
    log(`登录态已保存至: ${STORAGE_STATE_PATH}`);

    await browser.close();
    log('浏览器已关闭，登录流程结束');
  } catch (err) {
    log(`登录失败: ${err.message}`);
    await browser.close();
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('程序异常退出:', err);
    process.exit(1);
  });
}

module.exports = { main };
