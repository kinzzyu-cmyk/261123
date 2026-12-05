import assert from 'node:assert/strict'
import test from 'node:test'
import { canAssessSubmission, rubricFromAssessment, rubricPointTotal, sameRubric } from '../src/lms/assessment.js'

test('개별 평가는 제출·재제출·평가 완료 상태의 최신 제출만 작성할 수 있다', () => {
  for (const status of ['submitted', 'resubmitted', 'completed']) {
    assert.equal(canAssessSubmission({ status, submissionVersion: 2 }), true)
    assert.equal(canAssessSubmission({ status, submissionVersion: 0 }), false)
  }
  for (const status of ['not_started', 'in_progress', 'revision_requested'])
    assert.equal(canAssessSubmission({ status, submissionVersion: 1 }), false)
  assert.equal(canAssessSubmission(), false)
})

test('평가 당시 영역과 배점은 점수와 근거에서 분리해 비교하고 총 배점을 계산한다', () => {
  const criteria = ['조건', '비교', '재설계', '성찰'].map((label, index) => ({ label, points: index + 2 }))
  const assessment = { entries: criteria.map(entry => ({ ...entry, score: 1, rationale: '근거' })) }
  assert.deepEqual(rubricFromAssessment(assessment), criteria)
  assert.equal(sameRubric(rubricFromAssessment(assessment), criteria), true)
  assert.equal(sameRubric(criteria, [...criteria].reverse()), false)
  assert.equal(sameRubric(null, criteria), false)
  assert.equal(rubricFromAssessment({ entries: [{ label: '이전 데이터', points: 4 }] }), null)
  assert.equal(rubricPointTotal(criteria.map(entry => String(entry.points))), 14)
  assert.equal(rubricPointTotal(['4', '', '4', '4']), 12)
})
