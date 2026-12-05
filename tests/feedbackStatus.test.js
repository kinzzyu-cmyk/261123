import assert from 'node:assert/strict'
import test from 'node:test'
import { feedbackResolution, needsResubmissionHistory } from '../netlify/lms/feedbackStatus.mjs'
import { feedbackStatus } from '../src/lms/feedbackStatus.js'

const at = day => `2026-12-${String(day).padStart(2, '0')}T09:00:00.000Z`
const submissions = [1, 2, 3].map(version => ({ version, submittedAt: at(version * 2) }))
const project = { submissionVersion: 3 }
const request = { resubmitRequired: true, submissionVersion: 1, createdAt: at(3) }

test('같은 요청은 처음 충족한 재제출에 연결하고 평가 초안과 이전 평가를 최신 공개 평가와 구분한다', () => {
  for (const assessment of [{ published: false, submissionVersion: 3 }, { published: true, submissionVersion: 2 }]) {
    const resolved = feedbackResolution(request, project, submissions, assessment)
    assert.deepEqual(resolved, { resubmittedVersion: 2, evaluatedVersion: null })
  }
  const resolved = feedbackResolution(request, project, submissions, { published: true, submissionVersion: 3 })
  assert.deepEqual(feedbackStatus({ ...request, ...resolved, readAt: at(3) }), {
    read: '읽음', response: '반영 기록 미작성', resubmission: '재제출 완료', resubmittedVersion: 2, assessment: '평가 완료',
  })
})

test('수정 요청 시각, 요청 버전, 미연결 이전 기록을 각각 구분한다', () => {
  const resolve = (item, history = submissions) => feedbackResolution(item, project, history)
  assert.equal(resolve({ ...request, updatedAt: at(5) }).resubmittedVersion, 3)
  assert.equal(resolve({ ...request, submissionVersion: 2 }).resubmittedVersion, 3)
  assert.equal(resolve({ ...request, updatedAt: at(7) }).resubmissionUnverified, false)
  assert.equal(resolve({ ...request, updatedAt: at(6) }).resubmissionUnverified, true)
  assert.equal(resolve({ ...request, submissionVersion: undefined }).resubmissionUnverified, true)
  assert.equal(resolve(request, [{ version: 3 }]).resubmissionUnverified, true)
  assert.equal(resolve({ ...request, createdAt: undefined }).resubmissionUnverified, true)
  assert.equal(needsResubmissionHistory(project, [request]), true)
  assert.equal(needsResubmissionHistory(project, [{ ...request, submissionVersion: 3 }]), false)
  assert.equal(needsResubmissionHistory(project, [{ ...request, submissionVersion: undefined }]), false)
})

test('제출 전 요청의 첫 제출은 재제출로 처리하지 않으며 응답은 별도로 유지한다', () => {
  const initial = { ...request, submissionVersion: 0, createdAt: at(1), response: { adoption: '미반영' } }
  const resolved = feedbackResolution(initial, { submissionVersion: 1 }, submissions)
  assert.deepEqual(feedbackStatus({ ...initial, ...resolved }), {
    read: '미확인', response: '반영 기록 있음', resubmission: '재제출 필요', resubmittedVersion: '', assessment: '미평가',
  })
  assert.equal(feedbackStatus({}).resubmission, '재제출 요청 없음')
})
