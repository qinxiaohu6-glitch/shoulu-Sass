import type { Tool } from '../types/catalog.ts'
import { productBullets } from '../utils/product-profile.ts'

// Editorial translations for community listings. Match the submitted copy,
// so a new owner or an updated description never inherits stale claims.
// Source: https://unionuser.com/en/ and https://unionuser.com/en/pricing/
export function translatedTagline(ref: { slug: string; url: string; short: string }) {
  if (ref.slug === 'unionuser' && ref.url === 'https://unionuser.com/en/'
    && ref.short === 'UnionUser — Licensing Infrastructure for Desktop Apps') {
    return '桌面应用的授权与订阅管理平台'
  }
  return ''
}

const licensing = [
  {
    source: 'Offline Ed25519 license verification — client ships only the public key',
    en: { title: 'Offline verification', desc: 'Check Ed25519 signatures offline with just the public key in your app.' },
    zh: { title: '离线验证', desc: '客户端只需内置公钥，断网时也能用 Ed25519 验证许可证签名。' },
  },
  {
    source: 'Device limits, seats, trials, grace periods, and feature entitlements',
    en: { title: 'Flexible licensing', desc: 'Set device limits, seats, trial lengths, grace periods and access to individual features.' },
    zh: { title: '授权与试用规则', desc: '按套餐设置设备上限、席位、试用期、宽限期和功能权限。' },
  },
  {
    source: 'Stripe subscriptions and one-time purchases built in',
    en: { title: 'Stripe payments', desc: 'Sell subscriptions and one-time licenses through Stripe.' },
    zh: { title: 'Stripe 收款', desc: '支持订阅和一次性购买，适合同时销售订阅版与买断版。' },
  },
  {
    source: 'Customer self-service portal: claim licenses, move devices, download updates',
    en: { title: 'Customer portal', desc: 'Customers can claim keys, transfer licenses to new devices and download updates.' },
    zh: { title: '用户自助服务', desc: '用户可以自行领取许可证、更换绑定设备和下载更新。' },
  },
  {
    source: 'Multi-workspace with isolated data and branding subdomains',
    en: { title: 'Separate workspaces', desc: 'Keep data isolated and give each brand a dedicated subdomain.' },
    zh: { title: '多工作区', desc: '各工作区的数据相互隔离，可以为不同品牌配置独立子域名。' },
  },
  {
    source: 'Self-hosting available; free tier: 1 product, 100 licenses',
    en: { title: 'Deployment options', desc: 'Start with a hosted project or choose self-hosting for a private deployment.' },
    zh: { title: '部署方式', desc: '可以使用托管服务，也可以选择自托管，在自己的环境中部署。' },
  },
]

export function withProductNotes(tool: Tool): Tool {
  const short = translatedTagline({ slug: tool.slug, url: tool.url, short: tool.short_en })
  if (!short || tool.short_en !== tool.short_zh) return tool
  const translated = { ...tool, short_zh: short }
  const detail = tool.detail_en
  const lines = productBullets(tool.long_en)
  if (tool.detail_zh || tool.long_zh !== tool.long_en || lines.length !== licensing.length
    || !lines.every((line, index) => line === licensing[index]!.source)
    || detail?.features?.length !== 1 || detail.features[0]?.desc
    || detail.features[0]?.title.length !== 80 || !detail.features[0].title.startsWith('Licensing infrastructure for paid desktop apps:')) return translated

  const pricing = detail.pricing
  const translatedPrice = pricing && {
    ...pricing,
    label: pricing.label
      .replace(/^Free \((\d+) product, (\d+) licenses\)/, '免费版（$1 个产品，$2 个活跃许可证）')
      .replace(/Pro from (\$[\d.]+)\/month or (\$[\d.]+)\/year/, 'Pro 每月 $1 起或每年 $2')
      .replace('Lifetime $', '终身版 $'),
  }
  const originalFaqs = detail.faqs?.length ? detail.faqs : undefined
  return {
    ...translated,
    short_en: 'Desktop app licensing and billing',
    long_en: 'UnionUser gives desktop developers a way to sell software and manage access after purchase. Set trial and device limits for each plan, verify licenses offline and let customers move their licenses when they switch computers.',
    long_zh: 'UnionUser 帮助桌面软件开发者管理从试用、购买到换机的整个授权流程。开发者可以为不同套餐设置使用权限，用户即使离线也能验证许可证，换电脑时还能自行迁移授权。',
    detail_en: {
      ...detail, features: licensing.map(row => row.en),
      faqs: originalFaqs ?? [
        { q: 'Can a desktop app verify a license without internet access?', a: 'Yes. The app can verify the license signature locally with an Ed25519 public key.' },
        { q: 'How do customers switch computers?', a: 'Customers can transfer a license to another device through the self-service portal, subject to the plan’s device limit.' },
      ],
    },
    detail_zh: {
      ...detail, pricing: translatedPrice, features: licensing.map(row => row.zh),
      faqs: originalFaqs ?? [
        { q: '用户离线时还能验证许可证吗？', a: '可以。应用可使用内置的 Ed25519 公钥在本地验证许可证签名。' },
        { q: '用户更换电脑后，如何迁移授权？', a: '用户可以登录自助服务门户，将许可证迁移到新设备。可用设备数量取决于所购买的套餐。' },
      ],
    },
  }
}
