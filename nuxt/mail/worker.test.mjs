import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { compose, drain } from './worker.mjs'

const now = Math.floor(Date.now() / 1000) + 60
const sender = { NUXT_MAIL_FROM: 'DirTool <hello@example.org>', NUXT_MAIL_REPLY_TO: 'support@example.org', NUXT_MAIL_API_KEY: 'test-only' }
function setup() {
  const db = new DatabaseSync(':memory:')
  for (const sql of ['schema.sql', ...['submission-intake', 'badge-review', 'badge-cache', 'mail'].map(x => 'migrations/2026-12-26-' + x + '.sql')]) {
    db.exec(readFileSync(new URL('../server/database/' + sql, import.meta.url), 'utf8'))
  }
  const DB = { prepare(sql) {
    const stmt = db.prepare(sql)
    return { bind: (...args) => ({ first: () => stmt.get(...args), run: () => stmt.run(...args) }) }
  } }
  db.prepare(`INSERT INTO submissions(id,slug,url,domain,name,short,category,email,owner_email,owner_sub,created_at,updated_at,intake,badge_key,mail_locale)
    VALUES('s1','tool','https://example.org','example.org','Tool <b>','description','other','wrong@example.org','user@example.org','u1',?,?,'badge_pending',?,'zh')`).run(now, now, 'b'.repeat(24))
  return { db, env: { DB, ...sender } }
}

test('badge instructions, reminder and expiry use the verified recipient and actual deadline', async () => {
  const { db, env } = setup()
  const mails = []
  const send = async (_, req) => { mails.push(JSON.parse(req.body)); return Response.json({id: 'ok'}) }
  await drain(env, now + 1, send)
  assert.equal(mails.length, 2)
  assert.deepEqual(mails[0].to, ['user@example.org'])
  assert.match(mails[0].text, /data-dirtool="b{24}"/)
  assert.ok(mails[0].html.includes('&lt;a href=') && !mails[0].html.includes('<b>'))
  assert.deepEqual(mails[1].to, ['support@example.org'])
  await drain(env, now + 6 * 86400, send)
  assert.match(mails[2].subject, /即将到期/)
  db.exec("UPDATE submissions SET status='rejected',intake='badge_expired'")
  await drain(env, now + 7 * 86400, send)
  assert.match(mails[3].subject, /已过期/)
  db.close()
})

test('duplicate review, stale badge reminders, internal notes and concurrent drains', async () => {
  const { db, env } = setup()
  db.exec("UPDATE submissions SET status='rejected'; UPDATE submissions SET intake='badge',status='approved'")
  db.exec("UPDATE submissions SET status='rejected',notes='internal',public_reason='fix <title>'; UPDATE submissions SET status='rejected'")
  const mails = []
  const send = async (_, req) => { mails.push(JSON.parse(req.body)); return Response.json({id:'ok'}) }
  await Promise.all([drain(env, now + 6 * 86400, send), drain(env, now + 6 * 86400, send)])
  assert.equal(mails.length, 2)
  const rejected = mails.find(m => m.subject.includes('未通过'))
  assert.match(rejected.html, /fix &lt;title&gt;/)
  assert.ok(!JSON.stringify(mails).includes('internal'))
  db.close()
})

test('payment callback publishes an app once, missing key preserves queue, retry uses the same key', async () => {
  const { db, env } = setup()
  db.exec("UPDATE submissions SET status='approved',plan='boost',intake='paid',listing_type='app',paid_at=123,mail_locale='en'; UPDATE submissions SET status='approved'")
  db.exec("UPDATE mail_outbox SET state='skipped' WHERE kind!='paid'")
  const attempts = []
  const send = async (_, req) => {
    attempts.push(req)
    return attempts.length === 1 ? new Response('', {status: 503}) : Response.json({id:'sent-id'})
  }
  await drain({ ...env, NUXT_MAIL_API_KEY: '' }, now + 1, send)
  assert.equal(attempts.length, 0)
  await drain(env, now + 2, send)
  await drain(env, now + 300, send)
  assert.equal(attempts.length, 1)
  await drain(env, now + 302, send)
  assert.equal(attempts[0].headers['Idempotency-Key'], attempts[1].headers['Idempotency-Key'])
  assert.equal(attempts[0].body, attempts[1].body)
  assert.match(attempts[0].body, /Payment confirmed/)
  assert.match(attempts[0].body, /dirtool.com\/apps\/tool/)
  assert.equal(db.prepare("SELECT count(*) n FROM mail_outbox WHERE state='sent'").get().n, 1)
  db.close()
})

test('website approval uses a localized product link and sharing links, hidden listings stay private', () => {
  const row = { status:'approved', name:'示例', slug:'tool', mail_locale:'zh', email:'owner@example.org' }
  const result = compose('approved', row, sender, now)
  assert.match(result.text, /zh\/products\/tool#listing-badge/)
  assert.match(result.html, /intent\/tweet/)
  assert.equal(compose('approved', { ...row, hidden: 1 }, sender, now), undefined)
})

test('ticket notifications go to the right side without transmitting private discussion', async () => {
  const { db, env } = setup()
  db.exec(`UPDATE mail_outbox SET state='skipped';
    INSERT INTO ticket VALUES('t','u','user@example.org','u','Question','open',1,1);
    INSERT INTO ticket_message VALUES('a','t','user','','private','[]',1),('b','t','user','','private','[]',2),('c','t','admin','','private','[]',3)`)
  const mails = []
  await drain(env, now + 10, async (_, req) => { mails.push(JSON.parse(req.body)); return Response.json({ id:'sent' }) })
  assert.deepEqual(mails.map(m => m.to[0]), ['support@example.org','user@example.org'])
  assert.ok(!JSON.stringify(mails).includes('private'))
  db.close()
})
