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
  assert.match(withAssessment, /Version 2/)
  assert.match(withAssessment, /근거가 구체적임/)
  assert.match(withAssessment, /최종 피드백/)
  const privatePrint = buildPrintPortfolio(project, { assessment: { ...assessment, published: false } }, 'full-assessment')
  assert.doesNotMatch(privatePrint, /PROCESS-BASED ASSESSMENT|근거가 구체적임|최종 피드백/)
})

test('PDF 권장 파일명은 학습자 코드, 제출 버전, 서울 날짜와 유형을 사용한다', () => {
  const context = { studentCode: 'FIT-2A-01', submissionVersion: 3 }
  const now = new Date('2026-12-04T15:00:00Z')
  assert.equal(printFilename(context, now, 'portfolio'), 'TODAYS_FIT_FIT-2A-01_v3_20261205_PORTFOLIO')
  assert.equal(printFilename(context, now, 'full'), 'TODAYS_FIT_FIT-2A-01_v3_20261205_LEARNING_PROCESS')
  assert.equal(printFilename(context, now, 'full-assessment'), 'TODAYS_FIT_FIT-2A-01_v3_20261205_ASSESSMENT')
})

test('인쇄 배색은 실제 이름과 HEX를 병기하며 추천 문구의 조사만 교정한다', () => {
  const project = fixture()
  const look = {
    number: 'LOOK 01', name: 'CLASSIC FORMAL', tone: 'classic',
    colors: ['웜 그레이', '저장된 사용자 색상'], items: { bottom: '슬랙스' },
    reason: '학교 작품전 발표이라는 TPO와 선선한 날 수업 시나리오를 함께 고려했습니다. 기본 셔츠와 테일러드 재킷로 착용 목적에 맞는 인상을 구성하고 기본 기장을 유지합니다.',
  }
  const html = buildPrintPortfolio(project, { recommendations: [look] }, 'full')
  assert.match(html, /웜 그레이 <span class="print-color-code">#a1978a/)
  assert.match(html, /저장된 사용자 색상<\/strong>/)
  assert.match(html, /<strong>#d8c9b5<\/strong>/)
  assert.equal((html.match(/학교 작품전 발표라는 TPO와/g) ?? []).length, 2)
  assert.equal((html.match(/테일러드 재킷으로 착용 목적/g) ?? []).length, 2)
  assert.match(look.reason, /발표이라는/)
})

test('재설계 페이지의 교사 피드백, 반영 이유, 최종 성찰은 각각 한 번 출력된다', () => {
  const project = fixture()
  const text = '긴 반영 이유 원문\n'.repeat(25) + '반영 이유의 마지막'
  const html = buildPrintPortfolio(project, {
    feedback: [{ title: '교사 의견', feedbackText: '교사 기록 원문', response: { reason: text } }],
  })
  assert.match(html, /DESIGN REDESIGN &amp; REFLECTION/)
  assert.match(html, /학생 피드백 반영 이유/)
  for (const value of [project.review.finalReflection, '교사 기록 원문', text])
    assert.equal(html.split(value).length, 2)
})

test('공개 평가 요약과 표는 현재 프로젝트 버전 대신 평가 당시 버전과 루브릭을 표시한다', () => {
  const html = buildPrintPortfolio(fixture(), {
    className: '2학년 1반', projectTitle: '발표 의복', submissionVersion: 7,
    assessment: { published: true, submissionVersion: 3, publishedAt: '2026-12-05T03:00:00Z',
      entries: [{ label: '평가 당시 영역', points: 12, score: 9, rationale: '확인 근거' }] },
  }, 'full-assessment')
  const assessment = html.split('print-page--assessment')[1]
  assert.match(assessment, /평가 대상 제출 버전<\/dt><dd>Version 3/)
  assert.doesNotMatch(assessment, /Version 7/)
  for (const text of ['FIT-2A-01', '테스터', '2학년 1반', '발표 의복', '2026-12-05 12:00:00', '9 / 12', '75%', '평가 당시 영역'])
    assert.ok(assessment.includes(text), text)
})

test('긴 재설계 기록은 다단 영역 뒤의 단일 열에 이어지며 근거와 기대 효과를 중복하지 않는다', () => {
  const project = fixture()
  const reasons = Array.from({ length: 16 }, (_, index) => `실제 착용 동작에서 겨드랑이 여유를 점검했다. ${index + 1}번\n`)
  project.studio.replaceReason = reasons.join('')
  project.studio.clientConnection = '기대 효과 원문'
  const html = buildPrintPortfolio(project, {}, 'portfolio')
  const [columns, continuation] = html.split('class="print-redesign-continuation"')
  assert.ok(continuation)
  assert.doesNotMatch(columns, /실제 착용 동작에서|기대 효과 원문/)
  assert.match(continuation, /자작 의상을 활용한 디자인 재설계<span> \(계속\)/)
  for (const value of [...reasons, project.studio.clientConnection])
    assert.equal(html.split(value).length, 2)
  assert.doesNotMatch(buildPrintPortfolio(fixture(), {}, 'portfolio'), /print-redesign-continuation/)
})

test('중간 길이의 성찰과 최종 피드백도 연속 표 머리글을 가지며 본문을 한 번 보존한다', () => {
  const project = fixture()
  const reflectionLines = Array.from({ length: 10 }, (_, index) => `무대에서 팔을 드는 동작을 다시 확인했다. ${index + 1}번\n`)
  const feedbackLines = Array.from({ length: 10 }, (_, index) => `안감의 여유를 확인하고 발표 자세를 비교하세요. ${index + 1}번\n`)
  project.review.finalReflection = reflectionLines.join('')
  const finalFeedback = feedbackLines.join('')
  const html = buildPrintPortfolio(project, { assessment: { published: true, finalFeedback } }, 'full-assessment')
  for (const [heading, lines] of [['최종 디자인 성찰', reflectionLines], ['교사 최종 피드백', feedbackLines]]) {
    assert.ok(html.includes(`aria-label="${heading}"`))
    const [first, ...rest] = lines
    assert.equal(html.split(`<p class="print-prose">${first}</p>`).length, 2)
    for (const line of rest) assert.equal(html.split(`<tr><td>${line}</td></tr>`).length, 2)
  }
})
