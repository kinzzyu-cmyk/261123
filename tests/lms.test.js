import assert from 'node:assert/strict'
import test from 'node:test'
import { createDraftSaver } from '../src/lms/draftSaver.js'
import { csvText } from '../src/lms/views.js'
import { identify } from '../netlify/lms/accounts.mjs'

test('Firebase 인증 시스템 장애와 만료된 사용자 토큰을 구분한다', async () => {
  const rejected = error => ({ auth: { verifyIdToken: async () => { throw error } } })
  const expired = Object.assign(new Error('expired'), { code: 'auth/id-token-expired' })
  const unavailable = Object.assign(new Error('unavailable'), { code: 'auth/insufficient-permission' })
  await assert.rejects(identify(rejected(expired), 'Bearer test-token'), { status: 401 })
  await assert.rejects(identify(rejected(unavailable), 'Bearer test-token'), error => error === unavailable)
})

test('자동 저장은 대기 중 입력을 합치고 성공 응답 후에만 리비전을 진행한다', async () => {
  const calls = []
  const statuses = []
  let draft = { impression: '첫 입력' }
  let acknowledge
  const saver = createDraftSaver({
    revision: 2, read: () => draft, delay: 5000,
    write(snapshot, revision) {
      calls.push([snapshot.impression, revision])
      if (calls.length > 1) return Promise.resolve({ revision: revision + 1 })
      return new Promise(resolve => { acknowledge = resolve })
    },
    report: status => statuses.push(status),
  })
  saver.enqueue()
  draft.impression = '저장할 입력'
  saver.enqueue()
  const flushing = saver.flush()
  draft.impression = '저장 중 추가 입력'
  saver.enqueue()
  assert.equal(saver.revision, 2)
  assert.equal(statuses.includes('saved'), false)
  acknowledge({ revision: 3 })
  await flushing
  assert.deepEqual(calls, [['저장할 입력', 2], ['저장 중 추가 입력', 3]])
  assert.equal(saver.revision, 4)
  assert.equal(saver.dirty, false)
})

test('오프라인 오류는 성공으로 처리하지 않고 재시도하며 충돌은 자동 덮어쓰기를 차단한다', async () => {
  let failure = new Error('offline')
  let calls = 0
  const statuses = []
  const saver = createDraftSaver({
    revision: 2, read: () => ({}),
    write: async () => {
      calls++
      if (failure) throw failure
      return { revision: 3 }
    },
    report: status => statuses.push(status),
  })
  saver.enqueue()
  await assert.rejects(saver.flush(), /offline/)
  assert.equal(statuses.includes('saved'), false)
  assert.equal(saver.dirty, true)
  failure = null
  await saver.flush()
  assert.equal(saver.revision, 3)
  failure = Object.assign(new Error('conflict'), { status: 409 })
  saver.enqueue()
  await assert.rejects(saver.flush(), /conflict/)
  saver.enqueue()
  await assert.rejects(saver.flush(), /conflict/)
  assert.equal(calls, 3)
  assert.equal(statuses.at(-1), 'conflict')
})

test('학습 CSV는 UTF-8 BOM, 셀 이스케이프와 수식 차단을 적용한다', () => {
  const output = csvText(['학습자 코드', '기록'], [['FIT-A-001', '  =1+2'], ['FIT-A-002', '쉼표, "따옴표"'], ['FIT-A-003', '\t@value']])
  assert.ok(output.startsWith('\uFEFF"학습자 코드","기록"\r\n'))
  assert.ok(output.includes('"\'  =1+2"'))
  assert.ok(output.includes('"쉼표, ""따옴표"""'))
  assert.ok(output.includes('"\'\t@value"'))
})
