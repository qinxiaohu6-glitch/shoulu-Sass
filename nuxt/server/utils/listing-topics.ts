/** Match product metadata only. Leave ambiguous drafts for the publisher to classify. */
const topics: [string, RegExp, string?][] = [
  ['social', /video (chat|call)|cam chat|视频聊天|视频通话/, 'Video chat'],
  ['social', /video conferenc|video meeting|instant messaging|即时通讯/],
  ['video', /video (edit|compress|trim|cutter)|compress video|剪辑视频|视频(剪辑|编辑|压缩)/, 'Video editing'],
  ['video', /video generat|generate videos?|(?:image|text) to video|视频生成|图生视频|文生视频/, 'Video generation'],
  ['video', /video transcript|youtube transcript|视频转录/, 'Transcripts'],
  ['audio', /text to speech|voiceover|语音合成/, 'Text to Speech'],
  ['audio', /speech to text|audio transcript|语音转文字/, 'Transcripts'],
  ['audio', /music generat|compose music|音乐生成/, 'Music'],
  ['audio', /audio editor|voice generator|voice changer|音频编辑|变声器/],
  ['image', /image edit|photo edit|photo retouch|photo restora|图片编辑|照片修复/, 'Photo editing'],
  ['image', /image generat|text to image|generate images?|图像生成|文生图/, 'Image Generation'],
  ['image', /3d model|3d design|3d 建模/, '3D design'],
  ['image', /logo maker|graphic design|\b(?:ui|interface|interaction) design\b|\bdesign (?:and prototyping )?platform\b|平面设计|界面设计/],
  ['coding', /code assistant|coding assistant|coding agent|代码助手/, 'Code Assistant'],
  ['coding', /developer tools?|code editor|software development|api platform|开发工具|代码编辑器/],
  ['marketing', /seo (tool|audit|keyword)|backlink checker|keyword research|外链检测|关键词研究/, 'SEO'],
  ['marketing', /lead generation|email validation|sales prospect|客户开发/, 'Lead generation'],
  ['marketing', /email marketing|marketing automation|邮件营销/],
  ['finance', /bookkeeping|accounting software|invoice (maker|generator)|记账|开票软件/, 'Accounting'],
  ['finance', /(salary|tax|mortgage|savings|paycheck|loan|interest|fee) calculator|房贷计算|个税计算/, 'Calculators'],
  ['finance', /personal finance|stock market|portfolio tracker|个人理财/],
  ['business', /ecommerce|e commerce|shopify|电商/, 'Ecommerce'],
  ['business', /hr software|customer relationship|booking management|人力资源|客户关系管理/],
  ['education', /study planner|language learning|homework|exam prep|gpa calculator|在线学习|作业管理|考试备考/, 'Learning'],
  ['games', /puzzle game|word game|play (?:free |online )?games|game guide|益智游戏|在线游戏/, 'Games'],
  ['lifestyle', /fitness tracker|calorie (tracker|counter|calculator)|workout plan|健康管理|卡路里|健身计划/, 'Health'],
  ['utilities', /unit conver|\bcalculators?\b|单位换算|计算器/, 'Calculators'],
  ['utilities', /file (convert|compress)|pdf (convert|compress)|metadata remover|文件转换|文件压缩/, 'File tools'],
  ['writing', /text translation|document translation|ai translator|文档翻译|文本翻译/, 'Translation'],
  ['writing', /copywriting|ai writing|paraphrase|grammar checker|blog writer|写作助手|语法检查/, 'Writing'],
  ['productivity', /workflow automation|工作流自动化/, 'Automation'],
  ['productivity', /project management|productivity app|task management|note taking|项目管理|任务管理/],
  ['research', /research tool|search engine|knowledge base|academic search|citation manager|paper summary|学术搜索|搜索引擎/],
  ['chatbots', /chatbot|chat with ai|conversational ai|聊天机器人/, 'Chatbot'],
  ['chatbots', /ai agent|autonomous agent|智能体/, 'Agent'],
  ['chatbots', /ai assistant|ai 助手/],
]

const extraTags: [string, RegExp][] = [
  ['App Builder', /app builder|no code|low code/],
  ['Open Source', /open source|开源/],
  ['Presentation', /presentation maker|slides generator/],
  ['Meeting', /video meeting|video conferencing/],
  ['Search', /search engine|semantic search/],
  ['Avatar', /ai avatar|avatar generator/],
  ['API', /api platform|developer api|rest api/],
  ['Automation', /workflow automation|marketing automation/],
  ['Calculators', /calculator|计算器/],
]

export function listingTopics(metadata: string) {
  const text = metadata.slice(0, 4000).toLowerCase().replace(/[-_\s]+/g, ' ')
  const [category = '', , primary] = topics.find(([, pattern]) => pattern.test(text)) ?? []
  const tags = new Set<string>()
  if (primary) tags.add(primary)
  for (const [name, pattern] of extraTags) {
    if (tags.size === 4) break
    if (pattern.test(text)) tags.add(name)
  }
  return { category, tags: [...tags] }
}

// Google Play genre IDs and App Store labels differ. Keep the original in app_stores.
const storeTopics: Record<string, string[]> = {
  education: ['education', 'books', 'books and reference'],
  lifestyle: ['health and fitness', 'lifestyle', 'food and drink', 'medical', 'sports', 'travel', 'travel and local', 'beauty', 'parenting', 'weather'],
  image: ['art and design', 'graphics and design', 'photography'],
  video: ['photo and video', 'video players and editors'],
  audio: ['music', 'music and audio'],
  research: ['reference', 'news', 'news and magazines'],
  productivity: ['productivity'],
  coding: ['developer tools'],
  business: ['business', 'shopping'],
  finance: ['finance'],
  games: ['games', 'game', 'entertainment'],
  social: ['social', 'social networking', 'communication', 'dating'],
  utilities: ['tools', 'utilities', 'navigation', 'maps and navigation'],
}

export function appCategory(raw: string) {
  const key = raw.trim().toLowerCase().replace(/&/g, ' and ').replace(/[_\s]+/g, ' ')
  if (key.startsWith('game ')) return 'games'
  return Object.entries(storeTopics).find(([, names]) => names.includes(key))?.[0] ?? ''
}
