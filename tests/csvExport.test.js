import assert from 'node:assert/strict'
import test from 'node:test'
import { assessmentMetrics, csvText, formatKst, rowsForExport, safeFilenamePart } from '../src/lms/csvExport.js'
import { exportInternals } from '../netlify/lms/exports.mjs'

test('CSV 공통 변환은 KST, UTF-8 BOM, 여러 줄과 수식 주입 방지를 유지한다', () => {
  assert.equal(formatKst('2026-12-04T15:01:02.000Z'), '2026-12-05 00:01:02')
  const output = csvText(['코드', '기록'], [['001', '=HYPERLINK("x")\n둘째 줄']])
  assert.ok(output.startsWith('\uFEFF'))
  assert.ok(output.includes('"\'=HYPERLINK(""x"")\n둘째 줄"'))
  assert.ok(output.includes('"\u200c001"'))
  assert.equal(safeFilenamePart('2/3반:*?'), '2-3반---')
})

test('평가 점수는 0점과 미평가 빈값을 구분하고 당시 배점으로 합산한다', () => {
  const assessment = { entries: [
    { label: '영역 A', points: 4, score: 0 },
    { label: '영역 B', points: 6, score: 3 },
  ] }
  assert.deepEqual(assessmentMetrics(assessment), { total: 3, maximum: 10, percentage: 30 })
  assert.deepEqual(assessmentMetrics({ entries: [{ points: 4, score: '' }], totalScore: null, percentage: '' }),
    { total: null, maximum: 4, percentage: null })
  const rows = rowsForExport('assessment', { records: [{
    studentCode: 'FIT-A', className: '2반', projectId: 'p1', submissionVersion: 1,
    assessmentStatus: '평가 완료', assessment: { ...assessment, published: true },
  }, {
    studentCode: 'FIT-B', className: '2반', projectId: 'p2', assessmentStatus: '미평가', assessment: null,
  }] })
  assert.equal(rows[0][12], 0)
  assert.equal(rows.at(-1)[12], '')
})

test('학급 통합 결과는 최신 제출 버전과 평가 버전이 다르면 이전 점수를 노출하지 않는다', () => {
  const rows = rowsForExport('summary', { records: [{
    studentCode: 'FIT-A', className: '2반', projectId: 'p1', submissionVersion: 2,
    assessmentStatus: '최신 제출 미평가', assessment: {
      published: true, submissionVersion: 1, entries: [{ label: '영역', points: 4, score: 4 }], finalFeedback: '이전 버전',
    },
  }] })
  assert.equal(rows[0][15], '')
  assert.equal(rows[0][19], '')
})

test('학습 기록 평탄화는 배열과 여러 단계의 실제 값을 누락하지 않는다', () => {
  const rows = exportInternals.flatten({ answer: '문장', history: [{ observation: '관찰' }, { observation: '해석' }] })
  assert.deepEqual(rows, [
    { item: 'answer', content: '문장' },
    { item: 'history[0].observation', content: '관찰' },
    { item: 'history[1].observation', content: '해석' },
  ])
})
