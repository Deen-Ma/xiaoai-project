const https = require('https');
const fs = require('fs');
const path = require('path');

// arXiv API配置
const ARXIV_API_BASE = 'https://export.arxiv.org/api/query';

// 确保输出目录存在
const outputDir = path.join(__dirname, 'papers');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

// 获取arXiv论文
async function fetchArxivPapers(query, maxResults = 10, daysBack = 7) {
  return new Promise((resolve, reject) => {
    // 计算一周前的日期
    const today = new Date();
    const weekAgo = new Date(today.getTime() - (daysBack * 24 * 60 * 60 * 1000));
    const weekAgoStr = weekAgo.toISOString().split('T')[0].replace(/-/g, '');
    
    const params = new URLSearchParams({
      search_query: query,
      start: 0,
      max_results: maxResults,
      sortBy: 'submittedDate',
      sortOrder: 'descending'
    });
    
    const urlObj = new URL(`${ARXIV_API_BASE}?${params.toString()}`);
    const options = {
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NewsBot/1.0)'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      
      res.on('data', (chunk) => {
        data += chunk;
      });
      
      res.on('end', () => {
        try {
          // 解析XML响应
          const papers = parseArxivXML(data);
          // 过滤最近一周的论文
          const recentPapers = papers.filter(paper => {
            if (!paper.published) return false;
            const paperDate = paper.published.substring(0, 10).replace(/-/g, '');
            return paperDate >= weekAgoStr;
          });
          resolve(recentPapers);
        } catch (error) {
          reject(new Error(`解析arXiv响应失败: ${error.message}`));
        }
      });
    });

    req.on('error', (error) => {
      reject(new Error(`arXiv请求失败: ${error.message}`));
    });

    req.end();
  });
}

// 解析arXiv XML响应
function parseArxivXML(xmlData) {
  const papers = [];
  
  // 简单的XML解析，提取entry标签
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/g;
  let match;
  
  while ((match = entryRegex.exec(xmlData)) !== null) {
    const entry = match[1];
    
    // 提取标题
    const titleMatch = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    const title = titleMatch ? titleMatch[1].replace(/^\s+|\s+$/g, '') : '';
    
    // 提取摘要
    const summaryMatch = entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/);
    const summary = summaryMatch ? summaryMatch[1].replace(/^\s+|\s+$/g, '') : '';
    
    // 提取作者
    const authorMatches = entry.match(/<name>([^<]+)<\/name>/g);
    const authors = authorMatches ? authorMatches.map(a => a.replace(/<\/?name>/g, '')) : [];
    
    // 提取发布日期
    const publishedMatch = entry.match(/<published>([^<]+)<\/published>/);
    const published = publishedMatch ? publishedMatch[1] : '';
    
    // 提取论文ID
    const idMatch = entry.match(/<id>([^<]+)<\/id>/);
    const id = idMatch ? idMatch[1] : '';

    // 提取PDF链接
    const pdfLinkMatch = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/);
    const pdfLink = pdfLinkMatch ? pdfLinkMatch[1].replace(/&amp;/g, '&') : '';

    // 提取arXiv ID（用于构建链接）
    const arxivIdMatch = id.match(/arxiv\.org\/abs\/(\d+\.\d+)/);
    const arxivId = arxivIdMatch ? arxivIdMatch[1] : '';

    if (title && summary) {
      papers.push({
        title: title,
        summary: summary,
        authors: authors,
        published: published,
        id: id,
        arxivId: arxivId,
        pdfLink: pdfLink,
        arxivLink: `https://arxiv.org/abs/${arxivId}`
      });
    }
  }
  
  return papers;
}

// 获取具身智能和大模型相关论文
async function getAIResearchPapers() {
  try {
    console.log('正在获取Agent相关论文...');
    // 使用测试验证的有效搜索策略
    const embodiedPapers = await fetchArxivPapers('ti:"multiagent system" OR ti:"agent planning" OR ti:"agent network" OR ti:"AI agent" OR ti:"AI agent frameworks" OR ti:"Multi-Agent Reinforcement Learning"', 20, 30);
    
    console.log('正在获取大模型相关论文...');
    // 使用测试验证的有效搜索策略
    const llmPapers = await fetchArxivPapers('ti:"large language model" OR ti:"LLM" OR ti:"foundation model" OR ti:"transformer" OR ti:"language model" OR ti:"GPT" OR ti:"BERT"', 20, 30);
    
    const allPapers = [...embodiedPapers, ...llmPapers];
    
    console.log(`成功获取 ${allPapers.length} 篇AI研究论文（最近30天）`);
    
    return allPapers;
  } catch (error) {
    console.error('获取arXiv论文失败:', error.message);
    return [];
  }
}

// 生成论文摘要文本
function generateArxivSummary(papers) {
  if (papers.length === 0) {
    return '暂无最新AI研究论文信息。';
  }
  
  let summary = '以下是arXiv最新AI研究论文摘要：';
  
  papers.forEach((paper, index) => {
    const shortSummary = paper.summary.substring(0, 150) + '...';
    summary += ` ${index + 1}、${paper.title}（作者：${paper.authors.slice(0, 3).join(', ')}，发布时间：${paper.published.substring(0, 10)}）。摘要：${shortSummary}`;
  });
  
  return summary;
}

// 本地处理论文信息
function processArxivPapers(papers) {
  return papers.map(paper => ({
    title: paper.title,
    summary: paper.summary.substring(0, 200) + '...', // 截取前200字符
    authors: paper.authors.slice(0, 3), // 只取前3个作者
    published: paper.published.substring(0, 10), // 只取日期部分
    id: paper.id
  }));
}

// 保存论文信息到JSON文件
function savePapersToJson(papers) {
  try {
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD格式
    const fileName = `papers_${today}.json`;
    const filePath = path.join(outputDir, fileName);

    const papersData = {
      date: today,
      totalPapers: papers.length,
      papers: papers.map(paper => ({
        title: paper.title,
        authors: paper.authors,
        published: paper.published.substring(0, 10),
        arxivId: paper.arxivId,
        summary: paper.summary,
        arxivLink: paper.arxivLink,
        pdfLink: paper.pdfLink,
        id: paper.id
      }))
    };

    fs.writeFileSync(filePath, JSON.stringify(papersData, null, 2), 'utf8');
    console.log(`论文信息已保存到: ${filePath}`);
    return filePath;
  } catch (error) {
    console.error('保存论文信息失败:', error.message);
    return null;
  }
}

// 翻译英文摘要为中文
async function translateAbstract(englishAbstract) {
  try {
    // 读取配置文件获取DeepSeek API密钥
    const config = {};
    try {
      const configData = fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8');
      Object.assign(config, JSON.parse(configData));
    } catch (error) {
      console.error('读取配置文件失败:', error.message);
    }

    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || config.deepseekApiKey || '';

    if (!DEEPSEEK_API_KEY) {
      console.warn('未找到DeepSeek API密钥，跳过翻译');
      return englishAbstract;
    }

    const postData = JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        {
          role: 'user',
          content: `请将以下英文论文摘要翻译成中文，保持专业性和准确性，不要添加任何解释或额外内容：

${englishAbstract}`
        }
      ],
      max_tokens: 2000,
      temperature: 0.3,
      top_p: 0.9
    });

    const options = {
      hostname: 'api.deepseek.com',
      port: 443,
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_API_KEY}`,
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    return new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.choices && result.choices[0]) {
              resolve(result.choices[0].message.content.trim());
            } else {
              reject(new Error('翻译API返回格式错误'));
            }
          } catch (error) {
            reject(new Error(`翻译响应解析失败: ${error.message}`));
          }
        });
      });

      req.on('error', (error) => {
        console.warn('翻译请求失败:', error.message);
        resolve(englishAbstract); // 翻译失败时返回原文
      });

      req.write(postData);
      req.end();
    });
  } catch (error) {
    console.warn('翻译过程出错:', error.message);
    return englishAbstract; // 出错时返回原文
  }
}

// 生成Markdown文档（包含中英文摘要）
async function generatePapersMarkdown(papers) {
  try {
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD格式
    const fileName = `AI论文摘要_${today}.md`;
    const filePath = path.join(outputDir, fileName);

    let markdown = `# AI研究论文摘要\n\n`;
    markdown += `**生成日期**: ${today}\n`;
    markdown += `**论文总数**: ${papers.length}\n`;
    markdown += `**说明**: 包含英文原文摘要和中文翻译摘要\n\n`;
    markdown += `---\n\n`;

    console.log('开始翻译论文摘要...');

    for (let i = 0; i < papers.length; i++) {
      const paper = papers[i];

      markdown += `## ${i + 1}. ${paper.title}\n\n`;
      markdown += `**作者**: ${paper.authors.slice(0, 5).join(', ')}${paper.authors.length > 5 ? ' 等' : ''}\n\n`;
      markdown += `**发布日期**: ${paper.published.substring(0, 10)}\n\n`;
      markdown += `**arXiv链接**: [${paper.arxivId}](${paper.arxivLink})\n\n`;
      markdown += `**PDF链接**: [下载PDF](${paper.pdfLink})\n\n`;

      // 英文摘要
      markdown += `### 📑 English Abstract\n\n`;
      markdown += `${paper.summary}\n\n`;

      // 中文翻译摘要
      console.log(`翻译第 ${i + 1}/${papers.length} 篇论文摘要...`);
      const chineseSummary = await translateAbstract(paper.summary);
      markdown += `### 📝 中文摘要\n\n`;
      markdown += `${chineseSummary}\n\n`;

      markdown += `---\n\n`;
    }

    fs.writeFileSync(filePath, markdown, 'utf8');
    console.log(`Markdown文档已生成: ${filePath}`);
    return filePath;
  } catch (error) {
    console.error('生成Markdown文档失败:', error.message);
    return null;
  }
}

module.exports = {
  getAIResearchPapers,
  generateArxivSummary,
  processArxivPapers,
  savePapersToJson,
  generatePapersMarkdown
}; 