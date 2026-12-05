import assert from 'node:assert/strict'
import test from 'node:test'
import { assessmentMetrics, csvText, exportDefinition, formatKst, rowsForExport, safeFilenamePart } from '../src/lms/csvExport.js'
import { exportInternals } from '../netlify/lms/exports.mjs'
import { stagePayloads } from '../netlify/lms/model.mjs'
import { createDemoSession } from '../src/demo.js'
import { saveLabSnapshot } from '../src/fitLab.js'
import { learningRecordLabel } from '../src/lms/learningFields.js'

test('CSV 공통 변환은 KST, UTF-8 BOM, 여러 줄과 수식 주입 방지를 유지한다', () => {
  assert.equal(formatKst('2026-12-04T15:01:02.000Z'), '2026-12-05 00:01:02')
  const output = csvText(['코드', '기록'], [['001', '=HYPERLINK("x")\n둘째 줄']])
  assert.ok(output.startsWith('\uFEFF'))
  assert.ok(output.includes('"\'=HYPERLINK(""x"")\n둘째 줄"'))
  assert.ok(output.includes('"\u200c001"'))
  assert.equal(safeFilenamePart('2/3반:*?'), '2-3반---')
})

test('수식 시작 문자와 선행 제어문자를 중화하면서 원문과 일반 여러 줄 셀을 보존한다', () => {
  for (const input of ['  +1', '-1+2', '\t=1', '\r@SUM(1)', '\u0000=1', ' \u001b메모', '\u200b=1', '\u200e＠SUM(1)', '＝1', '\ufeff-1']) {
    assert.equal(csvText(['기록'], [[input]]), `\ufeff"기록"\r\n"'${input}"`)
  }
  assert.equal(csvText(['기록'], [['첫 줄, "기록"\n\n둘째 문단']]), '\ufeff"기록"\r\n"첫 줄, ""기록""\n\n둘째 문단"')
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

test('학습 CSV는 7단계 한글 항목과 중첩 배열의 원본 경로를 함께 보존한다', () => {
  const paths = [
    ['DESIGN BRIEF', 'impression', '의뢰인이 원하는 인상'],
    ['MY FIRST FIT', 'savedPrediction.predictionReason', '저장한 사전 예측 · 예측 이유'],
    ['FIT RECOMMENDATION', 'recommendations[0].items.top', '시스템 추천 1 · 의복 구성 · 상의'],
    ['FIT LAB', 'history[1].comparison.styleRows[2].changed', '실험 2 · A/B 비교 결과 · 배색·실루엣 비교 항목 3 · 변화 여부'],
    ['FIT LAB', 'history[1].b.walkMinutes', '실험 2 · 조건 B · 걷는 시간(분)'],
    ['MY DESIGN STUDIO', 'replaceReason', '교체한 이유'],
    ['DESIGN REVIEW', 'finalReflection', '최종 디자인 성찰'],
    ['MY STYLE BOARD', 'completed', '보드 저장 완료 여부'],
    ['FIT LAB', 'history[0].unknownField', 'history[0].unknownField'],
  ]
  const content = '첫째 문단\n\n둘째 문단'
  const records = paths.map(([stageName, item]) => ({ stageName, item, content }))
  const fields = exportDefinition('learning').columns
  assert.deepEqual(rowsForExport('learning', { records }).map(row => [
    row[fields.indexOf('기록 항목 코드')], row[fields.indexOf('기록 항목')], row[fields.indexOf('기록 내용')],
  ]), paths.map(([, path, label]) => [path, label, content]))
})

test('피드백 CSV는 미작성 응답, 재제출 완료, 평가 완료와 요청 당시 버전을 분리한다', () => {
  const [row] = rowsForExport('feedback', { records: [{
    submissionVersion: 1, revisionRequested: true, resubmitRequired: true, readAt: '2026-12-05',
    resubmittedVersion: 2, evaluatedVersion: 2, response: null,
  }] })
  const result = Object.fromEntries(exportDefinition('feedback').columns.map((column, index) => [column, row[index]]))
  assert.deepEqual([result['제출 버전'], result['확인된 재제출 버전'], result['학생 읽음 여부']], [1, 2, '읽음'])
  assert.deepEqual([result['학생 반영 기록 상태'], result['재제출 상태'], result['최신 제출 평가 상태']], ['반영 기록 미작성', '재제출 완료', '평가 완료'])
  for (const label of ['새로 알게 된 점', '피드백 반영 여부', '수정한 요소', '수정 또는 미반영 이유', '학생 응답 일시'])
    assert.equal(result[label], '')
})

test('가상 학습 기록과 제출 스냅샷에 저장되는 항목은 모두 한글 표시명이 있다', () => {
  const stages = {
    home: '수업 시작', brief: 'DESIGN BRIEF', 'first-fit': 'MY FIRST FIT', recommendation: 'FIT RECOMMENDATION',
    lab: 'FIT LAB', studio: 'MY DESIGN STUDIO', review: 'DESIGN REVIEW', board: 'MY STYLE BOARD',
  }
  const draft = createDemoSession().workspace.active
  draft.lab.history = [saveLabSnapshot(draft)]
  for (const payloads of [stagePayloads(draft), exportInternals.draftStages(draft)]) {
    const unmapped = Object.entries(payloads).flatMap(([stage, payload]) =>
      exportInternals.flatten(payload).map(({ item }) => item).filter(item => learningRecordLabel(stages[stage], item) === item))
    assert.deepEqual(unmapped, [])
  }
})
