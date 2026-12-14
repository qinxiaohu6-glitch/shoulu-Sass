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
    zh: '收录归到它上线的那一周。已经付款的收录排在站长手动批准的前面，同一组里按票数排，每周一重置。空着表示这一周还没有上线的收录，不是榜已经满了。',
    en: 'A listing joins the week it went live. Paid listings stay ahead of listings the owner approved by hand, votes order each group, and the board resets every Monday. An empty week means nothing went live, not that the board is full.',
  },
  cta: {
    zh: '提交产品',
    en: 'Submit a product',
  },
} as const
