import { checkBadgeRow } from './badge-review.ts'
/**
 * Free and paid submission flow against an in-memory database.
 *
 * Proves the owner can publish an unpaid app, switch its link, and that a
 * payment still publishes immediately as dofollow. Other queued rows and a
 * catalogue row are left alone.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { isoWeekId } from '../../shared/utils/iso-week.ts'
import { listAdminCategories, listAdminTags, listAdminTools } from './admin-directory.ts'
import { directoryMeta } from './directory.ts'
import { appCategory, listingTopics } from './listing-topics.ts'
import { productPicks } from './product-picks.ts'
import { activateAdBooking, bookingWindow, createAdBooking, getAdBooking, setAdBookingStatus, slotConflict, stopAdBooking, upcomingMondays, weekAvailability } from './ad-bookings.ts'
import { emptyStoreInfo, parseAppStoreUrl } from '../../shared/utils/store-link.ts'
import { isHidden, setListingWeight, setOverride } from './overrides.ts'
import {
  adminRecord,
  confirmPayment,
  createSubmission,
  listedPath,
  listPublishedTools,
  submissionQueuePage,
  getPublicBySlug,
  publiclyListed,
  publicTool,
  reviewSubmission,
  setSubmissionFollow,
  SubmissionError,
  validate,
} from './submissions.ts'

const here = dirname(fileURLToPath(import.meta.url))

function schemaSql(includeLinkFollow = true): string {
  const sql = readFileSync(join(here, '../database/schema.sql'), 'utf8')
  if (includeLinkFollow) return sql
  const stripped = sql.replace(
    /\n  -- Owner override for an unpaid listing:[\s\S]*?\n  link_follow\s+TEXT\s+NOT NULL DEFAULT '',/,
    '',
  )
  if (stripped === sql || /\blink_follow\b/.test(stripped)) {
    throw new Error('could not remove link_follow from the schema')
  }
  return stripped
}

function openDb(includeLinkFollow = true, countTriggerWrites = false) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(schemaSql(includeLinkFollow))
  sqlite.exec(readFileSync(join(here, '../database/migrations/2026-12-26-submission-intake.sql'), 'utf8'))
  sqlite.exec(readFileSync(join(here, '../database/migrations/2026-12-26-badge-review.sql'), 'utf8'))
  if (includeLinkFollow) sqlite.exec(readFileSync(join(here, '../database/migrations/2026-12-26-badge-cache.sql'), 'utf8'))
  sqlite.exec(readFileSync(join(here, '../database/migrations/2026-12-26-mail.sql'), 'utf8'))
  sqlite.prepare('INSERT INTO dir_tool (slug, status, is_paid, updated_at) VALUES (?, ?, ?, ?)').run('peachchat', 'approved', 1, 1)

  function statement(sql: string, params: unknown[] = []) {
    const norm = params.map((value) => (value === undefined ? null : typeof value === 'boolean' ? (value ? 1 : 0) : value))
    return {
      bind(...values: unknown[]) {
        return statement(sql, values)
      },
      async first<T>() {
        return (sqlite.prepare(sql).get(...norm) as T) ?? null
      },
      async all<T>() {
        return { results: sqlite.prepare(sql).all(...norm) as T[] }
      },
      async run() {
        const writes = () => Number(sqlite.prepare('SELECT total_changes() AS n').get()?.n)
        const before = countTriggerWrites ? writes() : 0
        const res = sqlite.prepare(sql).run(...norm)
        return { changes: countTriggerWrites ? writes() - before : Number(res.changes ?? 0) }
      },
    }
  }

  return {
    sqlite,
    db: {
      prepare: (sql: string) => statement(sql),
      async exec(sql: string) {
        sqlite.exec(sql)
      },
    },
  }
}

const appStore = {
  platform: 'android' as const,
  appId: 'com.example.flowtest',
  storeUrl: 'https://play.google.com/store/apps/details?id=com.example.flowtest',
  name: 'Flow Test',
  developer: 'Flow',
  description: 'Create & share with friends',
  icon: 'https://cdn.example.com/icon.png',
  screenshots: [] as string[],
  category: 'SOCIAL',
  genres: ['Social'],
  version: '1.0',
  updatedAt: '',
  releasedAt: '',
  priceLabel: 'Free',
  rating: 4.5,
  ratingCount: 10,
  size: '',
  minimumOsVersion: '',
  ageRating: '',
}

test('a short store blurb can be a free app submission and stays pending', async () => {
  assert.equal(appStore.description.length < 120, true)
  const clean = validate({
    listing_type: 'app',
    app_stores: [appStore],
    name: appStore.name,
    short: appStore.description,
    long: appStore.description,
    email: 'maker@example.com',
    logo: appStore.icon,
    plan: 'free',
  })
  assert.equal(clean.plan, 'free')
  assert.equal(clean.listing_type, 'app')
  assert.equal(clean.category, 'social')
  assert.equal(clean.app_stores[0]?.category, 'SOCIAL')

  const { db, sqlite } = openDb()
  sqlite.prepare(
    "INSERT INTO submissions (id, slug, url, domain, name, short, category, plan, status, created_at, updated_at) VALUES ('queued', 'queued-app', 'https://apps.apple.com/us/app/id1', 'apps.apple.com', 'Queued', 'Still waiting in the queue.', '', 'free', 'pending', 1, 1)",
  ).run()

  const row = await createSubmission(db, {
    listing_type: 'app',
    app_stores: [appStore],
    name: appStore.name,
    short: appStore.description,
    long: appStore.description,
    email: 'maker@example.com',
    logo: appStore.icon,
    maker: appStore.developer,
    plan: 'free',
  })
  assert.equal(row.plan, 'free')
  assert.equal(row.status, 'pending')
  assert.equal(row.paid_at, null)
  assert.equal(row.awaiting_payment, 0)
  assert.equal(publiclyListed(row), false)

  const published = await reviewSubmission(db, row.id, 'approve')
  assert.equal(published.status, 'approved')
  assert.equal(published.plan, 'free')
  assert.equal(published.paid_at, null)
  assert.equal(publiclyListed(published), true)
  assert.equal(publicTool(published).follow, 'nofollow')
  assert.equal(publicTool(published).is_paid, false)

  const dofollow = await setSubmissionFollow(db, row.id, 'dofollow')
  assert.equal(publicTool(dofollow).follow, 'dofollow')
  const nofollow = await setSubmissionFollow(db, row.id, 'nofollow')
  assert.equal(publicTool(nofollow).follow, 'nofollow')
  assert.equal(nofollow.status, 'approved')

  const queued = sqlite.prepare('SELECT plan, status, paid_at FROM submissions WHERE id = ?').get('queued') as {
    plan: string
    status: string
    paid_at: number | null
  }
  assert.equal(queued.plan, 'free')
  assert.equal(queued.status, 'pending')
  assert.equal(queued.paid_at, null)
  assert.equal(sqlite.prepare('SELECT is_paid, status FROM dir_tool WHERE slug = ?').get('peachchat')?.is_paid, 1)

  await setOverride(db, published.slug, 'hidden', true)
  assert.equal(await isHidden(db, published.slug), true)
  const weighted = await setListingWeight(db, published.slug, 40)
  assert.equal(weighted?.sort, 40)
  assert.equal(sqlite.prepare("SELECT status FROM submissions WHERE id = ?").get(row.id)?.status, 'approved')
})

test('submitted feature lines retain the detail beyond the old heading limit', () => {
  const description = 'A desktop client can verify a signed license using the public key shipped with the application.'
  const clean = validate({
    listing_type: 'website', url: 'https://long-feature.example.com', name: 'Long Feature', logo: 'https://example.com/logo.svg',
    short: 'A tagline long enough for the free floor.', long: 'B'.repeat(140),
    category: 'coding', tags: ['API'], email: 'maker@example.com', plan: 'free',
    features: '- Verification — ' + description + ' - Customer portal\nhttps://example.com',
  })
  assert.deepEqual(clean.features, [{ title: 'Verification', desc: description }, { title: 'Customer portal', desc: '' }])
})

test('a paid product still goes live on payment and stays dofollow', async () => {
  const { db } = openDb()
  const row = await createSubmission(db, {
    listing_type: 'website',
    url: 'https://flow-test.example.com',
    name: 'Flow Test Site',
    short: 'A tagline long enough for the free floor.',
    long: 'B'.repeat(140),
    category: 'chatbots',
    tags: ['API'],
    email: 'maker@example.com',
    logo: 'https://cdn.example.com/icon.png',
    plan: 'boost',
  })
  assert.equal(row.plan, 'boost')
  assert.equal(row.status, 'pending')
  assert.equal(row.awaiting_payment, 1)
  assert.equal(publiclyListed(row), false)

  const paid = await confirmPayment(db, row.id, 'ref-test')
  assert.equal(paid.status, 'approved')
  assert.equal(paid.paid_at != null, true)
  assert.equal(paid.awaiting_payment, 0)
  assert.equal(publiclyListed(paid), true)
  assert.equal(publicTool(paid).follow, 'dofollow')
  assert.equal(publicTool(paid).is_paid, true)
  await assert.rejects(
    () => setSubmissionFollow(db, row.id, 'nofollow'),
    (error: unknown) => error instanceof SubmissionError && error.code === 'follow_locked',
  )
})

test('new submissions cannot take an edited listing or a permanently removed address', async () => {
  const { db, sqlite } = openDb()
  sqlite.prepare("INSERT INTO tool_overrides (slug,hidden,removed,updated_at) VALUES ('peachchat-2',1,1,1)").run()
  const input = {
    listing_type: 'website', url: 'https://new-project.example.com', name: 'Peachchat',
    short: 'A new project shares a name with an existing site.',
    long: 'A'.repeat(150), category: 'chatbots', tags: ['API'],
    email: 'maker@example.com', logo: 'https://example.com/icon.png', plan: 'boost',
  }
  const row = await createSubmission(db, input)
  assert.equal(row.slug, 'peachchat-3')
  const paid = await confirmPayment(db, row.id, 'new-project-receipt')
  assert.ok(publiclyListed(paid))
  assert.equal(await isHidden(db, paid.slug), false)
  assert.equal(await isHidden(db, 'peachchat-2'), true)
})

test('a free website that meets the writing floor enters review and is not public yet', async () => {
  const { db } = openDb()
  const row = await createSubmission(db, {
    listing_type: 'website',
    url: 'https://free-site.example.com',
    name: 'Free Site',
    short: 'A tagline long enough for the free floor.',
    long: 'C'.repeat(140),
    category: 'chatbots',
    tags: ['API'],
    email: 'maker@example.com',
    logo: 'https://cdn.example.com/icon.png',
    plan: 'free',
  })
  assert.equal(row.status, 'pending')
  assert.equal(row.plan, 'free')
  assert.equal(row.awaiting_payment, 0)
  assert.equal(publiclyListed(row), false)
  assert.equal(publicTool(row).follow, 'nofollow')
})

test('a free website still has to clear the writing floor, and a retired plan is refused', () => {
  assert.throws(
    () =>
      validate({
        listing_type: 'website',
        url: 'https://short-copy.example.com',
        name: 'Short',
        short: 'Too brief',
        long: 'Also brief',
        category: 'chatbots',
        tags: ['API'],
        email: 'maker@example.com',
        logo: 'https://cdn.example.com/icon.png',
        plan: 'free',
      }),
    (error: unknown) => error instanceof SubmissionError && error.code === 'too_short',
  )
  assert.throws(
    () =>
      validate({
        listing_type: 'website',
        url: 'https://retired-plan.example.com',
        name: 'Retired',
        short: 'A tagline long enough for the free floor.',
        long: 'B'.repeat(140),
        category: 'chatbots',
        tags: ['API'],
        email: 'maker@example.com',
        logo: 'https://cdn.example.com/icon.png',
        plan: 'standard',
      }),
    (error: unknown) => error instanceof SubmissionError && error.code === 'plan_retired',
  )
})

test('public reads and the review list work before link_follow exists, and the owner can set it after approval', async () => {
  const { db, sqlite } = openDb(false)
  const columns = sqlite.prepare('PRAGMA table_info(submissions)').all() as { name: string }[]
  assert.equal(columns.some((column) => column.name === 'link_follow'), false)

  const row = await createSubmission(db, {
    listing_type: 'website',
    url: 'https://no-column.example.com',
    name: 'No Column',
    short: 'A tagline long enough for the free floor.',
    long: 'D'.repeat(140),
    category: 'chatbots',
    tags: ['API'],
    email: 'maker@example.com',
    logo: 'https://cdn.example.com/icon.png',
    plan: 'free',
  })
  const approved = await reviewSubmission(db, row.id, 'approve')
  assert.equal(publiclyListed(approved), true)
  assert.equal(publicTool(approved).follow, 'nofollow')

  const published = await listPublishedTools(db)
  assert.equal(published.find((tool) => tool.slug === approved.slug)?.follow, 'nofollow')

  const { items: queue } = await submissionQueuePage(db, 'approved', '', 1, 20)
  const visible = queue.find((item) => item.id === row.id)
  assert.ok(visible)
  assert.equal(adminRecord(visible).follow, 'nofollow')
  assert.equal(adminRecord(visible).status, 'approved')

  const changed = await setSubmissionFollow(db, row.id, 'dofollow')
  assert.equal(publicTool(changed).follow, 'dofollow')
  const back = await setSubmissionFollow(db, row.id, 'nofollow')
  assert.equal(publicTool(back).follow, 'nofollow')
  assert.equal(back.status, 'approved')
  const after = sqlite.prepare('PRAGMA table_info(submissions)').all() as { name: string }[]
  assert.equal(after.some((column) => column.name === 'link_follow'), true)
})

test('manual iOS entries preserve app identity and pass the same free and paid validation', () => {
  const store = emptyStoreInfo(parseAppStoreUrl('https://apps.apple.com/us/app/food/id6836671293', 'ios'))
  const fields = { name: 'Calories', description: 'Keep a food diary', icon: 'https://example.com/icon.png' }
  for (const plan of ['free', 'boost']) {
    const data = validate({
      listing_type: 'app', plan, name: fields.name, short: fields.description, long: fields.description,
      email: 'maker@example.com', logo: fields.icon, app_stores: [{ ...store, ...fields }],
    })
    assert.equal(data.plan, plan)
    assert.equal(data.app_stores[0]?.appId, '6836671293')
    assert.equal(data.app_stores[0]?.rating, null)
  }
})

test('public intake lookup returns only visible product paths before import', async () => {
  const { db, sqlite } = openDb()
  sqlite.prepare(`INSERT INTO submissions (id,slug,url,domain,name,short,category,status,created_at,updated_at)
    VALUES ('one','existing','https://site.example','site.example','Existing','Metadata','coding','approved',1,1)`).run()
  assert.equal(await listedPath(db, 'https://www.site.example/en/?ref=test'), '/products/existing')
  sqlite.exec("UPDATE submissions SET status='pending' WHERE id='one'")
  assert.equal(await listedPath(db, 'https://site.example'), null)
  sqlite.exec("UPDATE dir_tool SET url='https://www.editorial.example/en' WHERE slug='peachchat'")
  assert.equal(await listedPath(db, 'https://editorial.example/'), '/products/peachchat')
  sqlite.exec("INSERT INTO tool_overrides (slug,hidden,updated_at) VALUES ('peachchat',1,1)")
  assert.equal(await listedPath(db, 'https://editorial.example'), null)
  sqlite.exec("UPDATE submissions SET status='approved', listing_type='app' WHERE id='one'")
  sqlite.exec("INSERT INTO submission_store_identity VALUES ('macos','123','one')")
  assert.equal(await listedPath(db, '', { platform: 'ios', appId: '123' }), '/apps/existing')
  assert.equal(await listedPath(db, '', { platform: 'android', appId: '123' }), null)
})

test('product picks limit loaded cards, keep paid order and immediately drop hidden or withdrawn listings', async () => {
  const { db, sqlite } = openDb(false)
  const insert = sqlite.prepare(`INSERT INTO submissions
      (id, slug, url, domain, name, short, long_desc, category, plan, paid_at, status, created_at, updated_at)
      VALUES (?, ?, 'https://example.com', 'example.com', ?, 'Short', ?, 'coding', ?, ?, 'approved', ?, 1)`)
  const vote = sqlite.prepare('INSERT INTO votes (week,slug,voter,created_at) VALUES (?,?,?,?)')
  for (let i = 0; i < 300; i++) {
    const slug = 'example-' + i
    insert.run(slug, slug, slug, 'Private test of long text'.repeat(120), i === 1 ? 'boost' : 'free', i === 1 ? 1 : null, i + 1)
    if (i < 12) vote.run(isoWeekId(), slug, 'user', i)
  }
  vote.run(isoWeekId(), 'example-2', 'second', 100)
  const current = (await listPublishedTools(db, 1))[0]!
  const traced: string[] = []
  const scoped = { ...db, cacheScope: {}, prepare(sql: string) { traced.push(sql); return db.prepare(sql) } }
  const first = await productPicks(scoped, current)
  assert.equal(first.related.length, 4)
  assert.equal(first.popular.length, 5)
  const cards = [...first.related, ...first.popular, ...first.sameWeek]
  assert.ok(new Set(cards.map(card => card.slug)).size <= 11)
  assert.ok(first.sameWeek.length > 0)
  assert.ok(first.sameWeek.every(card => cards.filter(entry => entry.slug === card.slug).length === 1))
  assert.equal(first.popular[0]?.slug, 'example-1')
  assert.equal(first.popular[1]?.slug, 'example-2')
  assert.ok(!JSON.stringify(first).includes('Private test of long text'))
  assert.ok(!traced.some(sql => /long_desc|SELECT \* FROM submissions|week_archive/i.test(sql)))
  assert.ok(!first.related.some(card => card.slug === current.slug))
  sqlite.prepare("INSERT INTO tool_overrides (slug, hidden, updated_at) VALUES ('example-1',1,1)").run()
  sqlite.prepare("UPDATE submissions SET status='rejected' WHERE slug='example-2'").run()
  const next = await productPicks(scoped, current)
  assert.ok(![...next.related, ...next.popular, ...next.sameWeek].some(card => ['example-1','example-2'].includes(card.slug)))
  assert.equal(traced.filter(sql => sql.includes('LIMIT 500')).length, 1)
})

test('one availability read agrees with checkout for live, held, expired and overlapping ad weeks', async () => {
  const { db, sqlite } = openDb()
  const weeks = upcomingMondays(6)
  const now = Math.floor(Date.now() / 1000)
  sqlite.prepare(`INSERT INTO ads (id,slot,name,headline,url,start,end,created_at)
    VALUES ('x','board','Sample','Launch','https://example.com',?,?,?)`).run(weeks[1]!, weeks[1]!, now)
  for (const [i, stamp] of [[2, now], [4, now - 3600]] as const) {
    sqlite.prepare(`INSERT INTO ad_booking
      (order_id,slot,weeks,start,end,name,headline,url,email,amount_cents,created_at,updated_at)
      VALUES (?, 'board', 1, ?, ?, 'Sample','Launch','https://example.com','ad@example.com',999,?,?)`)
      .run(String(i), weeks[i]!, weeks[i]!, stamp, stamp)
  }
  for (const length of [1, 4]) {
    let count = 0
    const slots = await weekAvailability({ ...db, prepare(sql) { count++; return db.prepare(sql) } }, 'board', length, weeks)
    assert.equal(count, 1)
    for (const start of weeks) {
      const { end } = bookingWindow(start, length)
      assert.equal(slots[start], !(await slotConflict(db, 'board', start, end)))
    }
  }
})

test('bundle and sidebar compete for one hold, with retry, release and refund', async () => {
  const { db, sqlite } = openDb()
  try {
    const [start] = upcomingMondays()
    const reserve = (orderId: string) => createAdBooking(db, {
      ...bookingWindow(start!, 1), slot: 'sidebar', weeks: 1, orderId,
      name: 'Product', headline: 'Example product', url: 'https://example.com',
      email: 'owner@example.com', logo: '', amountCents: orderId === 'bundle' ? 1299 : 999,
    })
    const held = await Promise.all([reserve('initial'), reserve('other')])
    assert.equal(held.filter(Boolean).length, 1)
    await setAdBookingStatus(db, 'initial', 'cancelled')
    assert.ok(await reserve('bundle'))
    assert.equal(await reserve('same-email'), null)
    const results = await Promise.all([activateAdBooking(db, 'bundle'), activateAdBooking(db, 'bundle')])
    assert.ok(results.every(r => r.ok))
    assert.equal((await getAdBooking(db, 'bundle'))?.status, 'live')
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM ads WHERE active = 1').get()?.n, 1)
    assert.equal(await reserve('sold'), null)
    await stopAdBooking(db, 'bundle')
    assert.equal((await getAdBooking(db, 'bundle'))?.status, 'refunded')
    assert.equal(sqlite.prepare('SELECT count(*) AS n FROM ads WHERE active = 1').get()?.n, 0)
    assert.ok(await reserve('available'))
  } finally {
    sqlite.close()
  }
})

test('metadata suggestions survive validation and ambiguous copy stays unclassified', () => {
  for (const [text, category, tag] of [
    ['1-to-1 video chat', 'social', 'Video chat'],
    ['AI video editor', 'video', 'Video editing'],
    ['Image-to-video generator', 'video', 'Video generation'],
    ['Photo editor', 'image', 'Photo editing'],
    ['Open-source design platform for teams building digital products', 'image', 'Open Source'],
    ['营销 SEO audit', 'marketing', 'SEO'],
    ['Loan calculator', 'finance', 'Calculators'],
    ['Carpet calculator', 'utilities', 'Calculators'],
    ['Homework planner', 'education', 'Learning'],
    ['Calorie counter', 'lifestyle', 'Health'],
    ['Word game', 'games', 'Games'],
    ['Shopify platform', 'business', 'Ecommerce'],
  ] as const) {
    const guess = listingTopics(text)
    assert.equal(guess.category, category)
    assert.deepEqual(guess.tags, [tag])
    const clean = validate({
      listing_type: 'website', url: 'https://example.com', name: 'Product', logo: 'https://example.com/logo.svg',
      short: 'A tagline long enough for the free floor.', long: 'B'.repeat(140),
      category, tags: [tag.toUpperCase(), tag], email: 'maker@example.com', plan: 'free',
    })
    assert.deepEqual(clean.tags, [tag])
  }
  assert.deepEqual(listingTopics('Open the video on GitHub'), { category: '', tags: [] })
  assert.equal(appCategory('HEALTH_AND_FITNESS'), 'lifestyle')
  assert.equal(appCategory('Health & Fitness'), 'lifestyle')
  assert.equal(appCategory('GAME_PUZZLE'), 'games')
})

test('public and admin counts include accepted sites once and exclude apps and hidden listings', async () => {
  const { sqlite, db } = openDb()
  sqlite.exec(`UPDATE dir_tool SET category='video' WHERE slug='peachchat'`)
  const insert = sqlite.prepare(`INSERT INTO submissions
    (id, slug, url, domain, name, short, category, tags, status, listing_type, created_at, updated_at)
    VALUES (?, ?, 'https://example.com', 'example.com', 'Example', 'Demo', 'social',
            '["Video chat","video-chat"]', ?, ?, 1, 1)`)
  for (const slug of ['peachchat', 'second', 'hidden', 'pending', 'rejected', 'app']) {
    insert.run(slug, slug, ['pending', 'rejected'].includes(slug) ? slug : 'approved', slug === 'app' ? 'app' : 'website')
  }
  sqlite.exec("INSERT INTO tool_overrides (slug,hidden,updated_at) VALUES ('hidden',1,1)")
  const meta = await directoryMeta(db)
  const cats = await listAdminCategories(db, { pageSize: 100 })
  const tags = await listAdminTags(db, { pageSize: 100 })
  assert.equal(meta.categories.find(c => c.slug === 'social')?.count, 2)
  assert.equal(meta.categories.find(c => c.slug === 'video')?.count, 0)
  assert.equal(meta.tags.find(t => t.slug === 'video-chat')?.count, 2)
  assert.equal(cats.items.find(c => c.slug === 'social')?.toolCount, 2)
  assert.equal(tags.items.find(t => t.slug === 'video-chat')?.toolCount, 2)
  sqlite.close()
})

test('badge requests wait for installation, expire in seven days and recheck published links', async () => {
  const { db, sqlite } = openDb()
  try {
    const create = (domain:string, admin = false) => createSubmission(db, {
      url: 'https://' + domain, name: 'Review test', short: 'A product for testing the listing experience',
      long:'A listing with installation instructions. '.repeat(5), category:'coding',tags:['API'],
      email:'user@example.com',logo:'https://example.com/icon.png',plan:'free',
    }, { admin, badgeRequest:{page:'https://' + domain,key:'personal-badge'} })
    const owner = await create('owner.example', true)
    assert.equal(owner.intake, 'badge_pending')
    assert.equal(owner.badge_key, 'personal-badge')
    const row = await create('sample.example')
    const read = () => db.prepare('SELECT * FROM submissions WHERE id=?').bind(row.id).first<typeof row>().then(r => r!)
    assert.equal(row.intake,'badge_pending')
    await assert.rejects(reviewSubmission(db,row.id,'approve'))
    assert.equal(await checkBadgeRow(db,row,row.created_at + 60,async () => false),'missing')
    assert.equal(await checkBadgeRow(db,await read(),row.created_at + 120,async () => true),'verified')
    await reviewSubmission(db,row.id,'approve')
    const missing = row.created_at + 86400
    await checkBadgeRow(db,await read(),missing,async () => false)
    await checkBadgeRow(db,await read(),missing+3*86400,async () => { throw Error('offline') })
    assert.equal((await read()).link_follow,'dofollow')
    await checkBadgeRow(db,await read(),missing+3*86400+1,async () => false)
    assert.equal((await read()).link_follow,'nofollow')
    assert.equal((await read()).status,'approved')
    const expired = await create('expired.example')
    assert.equal(await checkBadgeRow(db,expired,expired.created_at+7*86400),'expired')
    await assert.rejects(reviewSubmission(db,expired.id,'approve'))
  } finally { sqlite.close() }
})

test('homepage gets the preview without attaching all generated screenshots to directory cards', async () => {
  const { db, sqlite } = openDb()
  try {
    const generated = 'https://dirtool-shots.pages.dev/123abc.webp'
    const original = 'https://example.org/original.jpg'
    for (const slug of ['unionuser', 'second', 'manual']) {
      sqlite.prepare(`INSERT INTO submissions
        (id, slug, url, domain, name, short, category, status, listing_type, shots, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'Example', 'Demo', 'coding', 'approved', 'website', ?, 1, 1)`)
        .run(slug, slug, 'https://' + slug + '.example', slug + '.example',
          JSON.stringify([slug === 'manual' ? original : generated]))
    }
    const cards = await listPublishedTools(db, 10, 'website', true)
    assert.deepEqual(cards.find(t => t.slug === 'unionuser')?.shots, [generated])
    assert.deepEqual(cards.find(t => t.slug === 'second')?.shots, [])
    assert.deepEqual(cards.find(t => t.slug === 'manual')?.shots, [original])
    assert.deepEqual((await listPublishedTools(db)).find(t => t.slug === 'second')?.shots, [generated])
  } finally { sqlite.close() }
})

test('only a visible, personal badge counts, including one inside the footer', async () => {
  const { containsBadge, badgeSnippet } = await import('./listing-badge.ts')
  const key = 'a'.repeat(24)
  const good = badgeSnippet(key)
  assert.ok(containsBadge('<footer>' + good + '</footer>', key))
  for (const html of [
    badgeSnippet('b'.repeat(24)), '<!--' + good + '-->', '<script>' + good + '</script>',
    '<div hidden>' + good + '</div>', '<div style="display: none">' + good + '</div>',
    good.replace('<img ', '<img style="opacity:0" '), good.replace('<a ', '<a class="hidden" '),
    good.replace('width="180"', 'width="1"'),
  ]) assert.equal(containsBadge(html, key), false, html)
})

test('badge verification publishes once, with no payment, even for overlapping checks', async () => {
  const { db, sqlite } = openDb(true, true)
  try {
    const revision = () => Number(sqlite.prepare('SELECT revision FROM directory_revision WHERE id=1').get()?.revision)
    const before = revision()
    const row = await badgeCandidate(db, 'first.example')
    const live = () => db.prepare('SELECT * FROM submissions WHERE id=?').bind(row.id).first<typeof row>().then(r => r!)
    const verify = () => checkBadgeRow(db, row, row.created_at + 2, async () => true)
    assert.deepEqual(await Promise.all([verify(), verify()]), ['published','published'])
    const approved = await live()
    assert.equal(approved.status, 'approved')
    assert.equal(approved.reviewer, 'badge-auto')
    assert.equal(approved.reviewed_at, row.created_at + 2)
    assert.equal(approved.paid_at, null)
    assert.equal(approved.link_follow, 'dofollow')
    assert.equal(approved.intake, 'badge')
    assert.equal(adminRecord(approved).badge_auto, true)
    assert.equal((await listPublishedTools(db))[0]?.slug, row.slug)
    await checkBadgeRow(db, approved, row.created_at + 86402, async () => true)
    assert.equal(sqlite.prepare("SELECT count(*) n FROM mail_outbox WHERE ref=? AND kind='approved'").get(row.id)?.n, 1)
    assert.equal(revision(), before + 1, 'publishing invalidates once, routine rechecks never do')
    await checkBadgeRow(db, await live(), row.created_at + 90000, async () => false)
    assert.equal(revision(), before + 1)
    await checkBadgeRow(db, await live(), row.created_at + 90000 + 3 * 86400, async () => false)
    assert.equal(revision(), before + 2, 'real link change invalidates')
    await checkBadgeRow(db, await live(), row.created_at + 90000 + 4 * 86400, async () => true)
    assert.equal(revision(), before + 3)
    sqlite.prepare("UPDATE submissions SET short='Updated product description' WHERE id=?").run(row.id)
    assert.equal(revision(), before + 4)
    assert.equal((await live()).reviewed_at, approved.reviewed_at)
    await reviewSubmission(db, row.id, 'reject')
    assert.equal(await verify(), 'closed')
    assert.equal((await live()).status, 'rejected')
  } finally { sqlite.close() }
})

function badgeCandidate(db: ReturnType<typeof openDb>['db'], domain: string) {
  const email = 'maker@example.org'
  const url = 'https://' + domain
  return createSubmission(db, {
    name: 'Editor', url, email, category: 'coding', tags: ['API'], logo: url + '/icon.png', plan: 'free',
    short: 'Build and preview your project locally', long: 'Test and document your application with our tools. '.repeat(4),
  }, { owner: { sub: 'maker', email }, badgeRequest: { page: url, key: 'd'.repeat(24) } })
}

test('verified exceptions stay in manual review after subsequent checks', async () => {
  const { db, sqlite } = openDb()
  try {
    for (const [index, change] of [
      "owner_email='other@example.org'", "short='Gambling and casino offers'", "listing_type='app'",
      "badge_page='https://other.example'", "category=''", "long_desc='short'", "notes='Hold'",
      "badge_page='https://case7.example/not-the-homepage'", "reviewer='admin'", "awaiting_payment=1",
      'hidden', 'duplicate', 'uncertain',
    ].entries()) {
      const row = await badgeCandidate(db, 'case' + index + '.example')
      const read = () => db.prepare('SELECT * FROM submissions WHERE id=?').bind(row.id).first<typeof row>().then(r => r!)
      if (change === 'hidden') await setOverride(db, row.slug, 'hidden', true)
      else if (change === 'duplicate') sqlite.prepare("INSERT INTO dir_tool (slug,url,updated_at) VALUES ('collision',?,1)").run(row.url)
      else if (change !== 'uncertain') sqlite.prepare('UPDATE submissions SET ' + change + ' WHERE id=?').run(row.id)
      const verdict = await checkBadgeRow(db, await read(), row.created_at + 1, async () => change === 'uncertain' ? 'review' as const : true)
      assert.equal(verdict, 'verified', change)
      const held = await read()
      assert.equal(held.intake, 'badge', change)
      assert.equal(held.status, 'pending', change)
      await checkBadgeRow(db, held, row.created_at + 86401, async () => true)
      assert.equal((await read()).status, 'pending', change)
    }
  } finally { sqlite.close() }
})

test('new submissions are visible from both admin lists before publication and search reaches older pages', async () => {
  const { db, sqlite } = openDb()
  try {
    const insert = sqlite.prepare(`INSERT INTO submissions
      (id,slug,url,domain,name,short,category,created_at,updated_at,intake,awaiting_payment)
      VALUES(?,?,?,?,?,'A product','coding',?,?,?,?)`)
    for (let i = 0; i < 205; i++) {
      const slug = 'release-test-' + i
      const domain = slug + '.example'
      const createdAt = (i + 1) * 86400
      insert.run(slug, slug, 'https://' + domain, domain, slug, createdAt, createdAt, i === 1 ? 'badge' : 'standard', i === 5 ? 1 : 0)
    }
    const newest = await submissionQueuePage(db, null, '', 1, 20)
    assert.equal(newest.items[0]?.slug, 'release-test-204')
    assert.equal(newest.total, 205)
    assert.equal(newest.items.length, 20)
    const old = await submissionQueuePage(db, 'pending', 'release-test-0', 6, 20)
    assert.equal(old.items[0]?.slug, 'release-test-0')
    assert.equal(old.page, 1)
    assert.equal((await submissionQueuePage(db, 'pending', '', 1, 20)).items[0]?.intake, 'badge')
    for (const status of ['pending','all']) {
      const list = await listAdminTools(db, { status, search: 'release-test-' })
      assert.equal(list.items[0]?.reviewId, 'release-test-204')
      assert.equal(list.total, status === 'pending' ? 204 : 205)
    }
    assert.equal((await listAdminTools(db, { status: 'pending_payment', search: 'release-test-' })).items[0]?.reviewId, 'release-test-5')
    assert.equal(await getPublicBySlug(db, 'release-test-204'), null)
  } finally {
    sqlite.close()
  }
})
