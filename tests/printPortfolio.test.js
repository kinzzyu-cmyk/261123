import assert from 'node:assert/strict'
import test from 'node:test'
import { createProject } from '../src/projectStore.js'
import { buildPrintPortfolio, printFilename } from '../src/printPortfolio.js'

function fixture() {
  const project = createProject()
  project.learner = { code: 'FIT-2A-01', alias: '테스터' }
  project.brief.impression = '단정한 인상'
  project.studio.replaceReason = '상하 비례를 조정한다.'
  project.review.finalReflection = '실제 착용 후 확인한다.'
  return project
}

test('포트폴리오 전용 옵션은 과정과 평가를 제외하고 실제 기록과 미기록 표시를 출력한다', () => {
  const html = buildPrintPortfolio(fixture(), { studentCode: 'FIT-2A-01', className: '2A' }, 'portfolio')
  assert.match(html, /DESIGN PORTFOLIO/)
  assert.match(html, /상하 비례를 조정한다/)
  assert.match(html, /등록된 이미지 없음/)
  assert.doesNotMatch(html, /DESIGN PROCESS &amp; REFLECTION/)
  assert.doesNotMatch(html, /PROCESS-BASED ASSESSMENT/)
})

test('전체 출력은 과정 원문을 포함하고 공개 평가 옵션에서만 공개 평가를 추가한다', () => {
  const project = fixture()
  const assessment = {
    published: true, submissionVersion: 2, publishedAt: '2026-12-05T01:00:00.000Z',
    entries: [{ label: '비판적 활용 및 성찰', points: 4, score: 3, rationale: '근거가 구체적임' }],
    finalFeedback: '최종 피드백',
  }
  const full = buildPrintPortfolio(project, { assessment }, 'full')
  const withAssessment = buildPrintPortfolio(project, { assessment }, 'full-assessment')
  assert.match(full, /DESIGN PROCESS &amp; REFLECTION/)
  assert.doesNotMatch(full, /PROCESS-BASED ASSESSMENT/)
  assert.match(withAssessment, /PROCESS-BASED ASSESSMENT/)
  assert.match(withAssessment, /근거가 구체적임/)
})

test('PDF 권장 파일명은 학습자 코드, 제출 버전과 서울 날짜를 사용한다', () => {
  assert.equal(printFilename({ studentCode: 'FIT-2A-01', submissionVersion: 3 }, new Date('2026-12-04T15:00:00Z')),
    'TODAYS_FIT_FIT-2A-01_v3_20261205')
})
