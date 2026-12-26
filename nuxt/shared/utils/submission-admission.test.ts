import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('Shanghai daily limits, verified routes and app identities', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../../server/database/schema.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../../server/database/migrations/2026-12-26-submission-intake.sql', import.meta.url), 'utf8'))
  const insert = db.prepare(`INSERT INTO submissions
    (id,slug,url,domain,name,short,category,created_at,updated_at,owner_sub,owner_email,intake,plan,listing_type,app_stores)
    VALUES (?,?,?,?,?,?,?, ?,0,?,?,?,?,?,?)`)
  const end = Date.parse('2026-12-26T16:00:00Z') / 1000
  let n = 0
  function submit(sub: string, email: string, route = 'standard', time = end - 1, appId = '') {
    const id = String(++n)
    insert.run(id, id, 'https://p' + id + '.test', id, id, 'sample', 'devtools', time,
      sub, email, route, route === 'paid' ? 'boost' : 'free', appId ? 'app' : 'website',
      appId ? JSON.stringify([{ platform: 'ios', appId }]) : '[]')
  }
  for (let i = 0; i < 3; i++) submit('first', 'maker@test.example')
  assert.throws(() => submit('first', 'another@test.example'), /personal_daily_limit/)
  assert.throws(() => submit('another', 'MAKER@test.example'), /personal_daily_limit/)
  for (let i = 0; i < 7; i++) submit('user' + i, 'user' + i)
  assert.throws(() => submit('eleventh', 'eleventh'), /global_daily_limit/)
  for (const route of ['paid', 'badge', 'owner']) {
    for (let i = 0; i < 21; i++) submit('first', 'maker@test.example', route)
  }
  submit('first', 'maker@test.example', 'standard', end)
  submit('first', 'maker@test.example', 'badge', end, '12345')
  assert.throws(() => submit('another', 'another', 'paid', end, '12345'), /duplicate_app/)
  db.close()
})
