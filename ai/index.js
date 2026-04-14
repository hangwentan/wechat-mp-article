const fs = require('fs');
const path = require('path');

// ==================== 配置 ====================

const AI_CONFIG_PATH = path.join(__dirname, '..', 'config', 'ai.json');

function loadAIConfig() {
  const defaults = {
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini'
  };

  if (!fs.existsSync(AI_CONFIG_PATH)) {
    return defaults;
  }

  try {
    const data = JSON.parse(fs.readFileSync(AI_CONFIG_PATH, 'utf-8'));
    return { ...defaults, ...data };
  } catch (err) {
    console.error('读取 AI 配置失败:', err.message);
    return defaults;
  }
}

const AI_CONFIG = loadAIConfig();
const BASE_URL = process.env.AI_BASE_URL || AI_CONFIG.baseUrl || 'https://api.openai.com/v1';
const API_KEY = process.env.AI_API_KEY || AI_CONFIG.apiKey || '';
const MODEL = process.env.AI_MODEL || AI_CONFIG.model || 'gpt-4o-mini';

// ==================== 工具函数 ====================

function log(msg) {
  const now = new Date().toLocaleString();
  console.log(`[${now}] [AI] ${msg}`);
}

async function callAI(systemPrompt, userContent) {
  if (!API_KEY) {
    throw new Error('未配置 AI API Key，请先编辑 config/ai.json 或设置 AI_API_KEY 环境变量');
  }

  const url = `${BASE_URL}/chat/completions`;
  const body = {
    model: MODEL,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent }
    ],
    temperature: 0.7
  };

  log(`请求模型: ${MODEL}`);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI 请求失败 (${res.status}): ${text}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('AI 返回内容为空');
  }

  return content.trim();
}

function loadPrompt(filename) {
  const filepath = path.join(__dirname, '..', 'prompts', filename);
  if (!fs.existsSync(filepath)) {
    throw new Error(`Prompt 文件不存在: ${filepath}`);
  }
  return fs.readFileSync(filepath, 'utf-8');
}

async function analyzeArticle(article) {
  const systemPrompt = loadPrompt('01_analyze_article.txt');
  const userContent = `${article.title}\n\n${article.content}`;
  const response = await callAI(systemPrompt, userContent);

  // 尝试提取 JSON
  const jsonMatch = response.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('AI 返回内容未包含 JSON');
  }

  try {
    const result = JSON.parse(jsonMatch[0]);
    return {
      company: article.company,
      ...result
    };
  } catch (err) {
    throw new Error(`JSON 解析失败: ${err.message}`);
  }
}

async function analyzeBatch(processedData) {
  const systemPrompt = loadPrompt('02_analyze_batch.txt');
  const userContent = JSON.stringify(processedData, null, 2);
  return await callAI(systemPrompt, userContent);
}

async function generateReport(batchAnalysis) {
  const systemPrompt = loadPrompt('03_generate_report.txt');
  const userContent = batchAnalysis;
  return await callAI(systemPrompt, userContent);
}

module.exports = {
  callAI,
  analyzeArticle,
  analyzeBatch,
  generateReport
};
