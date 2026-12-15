/**
 * Guest-facing copy for an empty weekly board.
 *
 * Product will replace these strings. Keep every sentence here so the weekly
 * page does not grow a second set. The current week and any archived week
 * with no rows share this object.
 */
export const WEEKLY_EMPTY_COPY = {
  title: {
    zh: '本周还没有上榜产品',
    en: 'No products on the board this week',
  },
  body: {
    zh: '本周还没有新产品上线。每周一开始新一轮排名，极速收录优先展示，同组按票数排序。',
    en: 'No products were published this week. A new board opens every Monday. Fast-Track listings appear first, and votes determine order within each group.',
  },
  cta: {
    zh: '提交产品',
    en: 'Submit a product',
  },
} as const
