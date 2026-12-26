import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { reserve } from '../src/media/cleanup.ts'
import { api } from './media.mjs'
import { setup, until } from './publish.mjs'
import { connect, disconnect } from './accounts.mjs'
import { creator, request } from './session.mjs'
import './schedule.mjs'
test('retry only a rejected destination, preserve success and sanitize logs', async () => {
  const { cookie, job } = await setup()
  const ig = job('instagram'),
    yt = job('youtube')
  const a = await api('/jobs', cookie, { ...ig, simulateFailure: true })
  const b = await api('/jobs', cookie, yt)
  const before = await until(
    cookie,
    (rows) =>
      rows.some((j) => j.status === 'failed') &&
      rows.some((j) => j.status === 'published'),
  )
  const successful = before.find((j) => j.id === b.id)
  const action = { version: 1, action: 'retry', snapshot: ig.snapshot }
  assert.equal(
    (await request('/jobs/' + b.id, cookie, action, 'PATCH')).status,
    409,
  )
  const path = '/jobs/' + a.id
  await api(path, cookie, action, 'PATCH')
  assert.equal((await request(path, cookie, action, 'PATCH')).status, 409)
  const after = await until(cookie, (rows) =>
    rows.every((j) => j.status === 'published'),
  )
  assert.deepEqual(
    after.find((j) => j.id === b.id),
    successful,
  )
  const log = await api(path + '/attempts', cookie)
  assert.deepEqual(
    log.map((r) => r.status),
    ['published', 'processing', 'failed'],
  )
  assert.doesNotMatch(JSON.stringify(log), /token|https?:|secret|checkpoint/i)
  assert.deepEqual(await api(path + '/attempts', (await creator()).cookie), [])
})
test('disconnected at wake, require original identity before resuming', async () => {
  const { cookie, job, accounts } = await setup()
  const { id } = await api('/jobs', cookie, {
    ...job('instagram'),
    due: Date.now() + 2000,
  })
  await disconnect(cookie, accounts[0])
  await until(cookie, (rows) => rows[0]?.status === 'attention')
  const body = { action: 'resume', version: 1 }
  assert.equal(
    (await request('/jobs/' + id, cookie, body, 'PATCH')).status,
    409,
  )
  await connect(cookie, 'instagram')
  await api('/jobs/' + id, cookie, body, 'PATCH')
  await until(cookie, (rows) => rows[0]?.status === 'published')
})
test('cleanup reserves only abandoned assets, preserving drafts and pending jobs', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE media_assets(id,upload,updated,status,owner,fingerprint DEFAULT 'f');
 CREATE TABLE posts(id,original,alternate,deleted,owner,draft);CREATE TABLE publish_jobs(asset,status,post,owner,metadata);
 INSERT INTO media_assets(id,upload,updated,status) VALUES(1,'a',0,'ready'),(2,'b',0,'ready'),(3,'c',0,'ready'),(4,'d',0,'uploading'),(5,'e',200,'uploading'),(6,'f',0,'ready'),(7,'g',0,'ready'),(8,'h',0,'ready');
 INSERT INTO posts(id,original,alternate,deleted) VALUES('a',1,2,NULL),('b',7,1,5),('c',8,NULL,5),('d',NULL,NULL,NULL);
 INSERT INTO publish_jobs(asset,status,post) VALUES(3,'scheduled','d'),(6,'published','d'),(7,'failed','b');`)
  assert.deepEqual(
    db
      .prepare(reserve)
      .all(100)
      .map((r) => r.id),
    [4, 6, 7, 8],
  )
  db.close()
})
test('unauthenticated application resources fail before body and record lookup', async () => {
  for (const path of [
    '/posts',
    '/accounts',
    '/jobs',
    '/jobs/other/attempts',
    '/media/other',
  ])
    assert.equal((await request(path)).status, 401)
  for (const path of ['/uploads', '/connect/youtube', '/confirm', '/jobs'])
    assert.equal((await request(path, '', {})).status, 401)
})
