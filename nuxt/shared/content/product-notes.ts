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
    long_en: 'UnionUser manages licensing and billing for desktop software. A developer can issue a license after purchase, set the number of devices a customer may activate and decide which features belong to each plan. The desktop client can verify a signature with a public key, so a user can keep working when the device is offline. Customers who replace a computer can release the old activation through a self-service portal. For a team evaluating the service, the most important variables are the number of products, the number of active licenses and whether the app needs automated payments or self-service trials. The free Developer tier supports one product, while Pro adds Stripe payments and trial management.',
    long_zh: 'UnionUser 为桌面软件提供授权与计费服务。开发者可以在用户购买后签发许可证，设置可激活的设备数量，并按套餐分配功能。客户端通过公钥验证签名，设备离线时仍可检查授权。用户更换电脑后，可以在自助门户中释放旧设备的激活记录。选型时建议先核对产品数量、活跃许可证规模，以及是否需要自动收款和自助试用。免费开发者方案适用于一个产品，Pro 方案增加了 Stripe 收款和试用管理。',
    detail_en: {
      ...detail, features: licensing.map(row => row.en),
      reviewed_on: '2026-12-16',
      use_cases: [
        { title: 'Indie desktop releases', desc: 'Issue keys for a first app and let buyers move their activation to another computer.' },
        { title: 'Paid upgrades', desc: 'Use plan entitlements to unlock premium features for customers after checkout.' },
      ],
      pros: ['Offline signature checks keep the signing secret off customer devices.', 'Customers can release an old device without opening a support ticket.'],
      cons: ['The free tier covers one product and up to 100 active licenses.', 'Stripe payments and self-signup trials require a paid plan.'],
      how_to_use: [...(detail.how_to_use || []), 'The publisher offers a 31-day Pro trial. Test device transfers and offline verification before moving existing licenses.'],
      faqs: originalFaqs ?? [
        { q: 'Can a desktop app verify a license without internet access?', a: 'Yes. The app can verify the license signature locally with an Ed25519 public key.' },
        { q: 'How do customers switch computers?', a: 'Customers can transfer a license to another device through the self-service portal, subject to the plan’s device limit.' },
      ],
    },
    detail_zh: {
      ...detail, pricing: translatedPrice, features: licensing.map(row => row.zh),
      reviewed_on: '2026-12-16',
      use_cases: [
        { title: '发布首款桌面应用', desc: '签发许可证，并让购买者自行将授权转移到新设备。' },
        { title: '付费功能升级', desc: '通过套餐权限，在付款后为客户解锁高级功能。' },
      ],
      pros: ['离线验签无需将签名私钥分发到客户设备。', '客户可以自行释放旧设备，无需提交工单。'],
      cons: ['免费版限一个产品和 100 个活跃许可证。', 'Stripe 收款和用户自助试用需要付费方案。'],
      how_to_use: ['开发商提供 31 天 Pro 试用期。迁移现有许可证前，可先测试设备转移和离线验签。'],
      faqs: originalFaqs ?? [
        { q: '用户离线时还能验证许可证吗？', a: '可以。应用可使用内置的 Ed25519 公钥在本地验证许可证签名。' },
        { q: '用户更换电脑后，如何迁移授权？', a: '用户可以登录自助服务门户，将许可证迁移到新设备。可用设备数量取决于所购买的套餐。' },
      ],
    },
  }
}
