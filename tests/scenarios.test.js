import test from 'node:test'
import assert from 'node:assert/strict'
import { CONDITION_OPTIONS, compareLook, recommendLooks } from '../src/recommendation.js'
import { defaultLabConditions, isControlledExperiment, labEvidence, saveLabSnapshot } from '../src/fitLab.js'
import { createProject } from '../src/projectStore.js'
import { finalBoardGaps, styleBoard } from '../src/portfolio.js'
import { SCENARIOS, scenarioById, scenarioConditions, scenarioForConditions, scenarioForProject } from '../src/scenarios.js'

test('세 디자인 의뢰는 추천 규칙이 지원하는 목적과 조건만 사용한다', () => {
  assert.equal(SCENARIOS.length, 3)
  for (const scenario of SCENARIOS) {
    for (const [key, options] of Object.entries(CONDITION_OPTIONS)) {
      assert.ok(options.includes(scenario.conditions[key]), `${scenario.id} ${key}`)
    }
    assert.equal(recommendLooks(scenario.conditions).length, 3)
  }
})

test('시나리오 정보가 없는 기존 프로젝트는 학교 작품전 발표로 조회된다', () => {
  assert.equal(scenarioForConditions().id, 'presentation')
  assert.equal(scenarioForConditions({ purpose: '알 수 없는 예전 값' }).id, 'presentation')
  assert.equal(scenarioForProject({ conditions: { purpose: '학교 작품전 발표' } }).id, 'presentation')
})

test('면접과 전시 탐방 시나리오는 실제 추천 목적에 연결된다', () => {
  assert.equal(scenarioForConditions({ purpose: '면접' }).id, 'interview')
  assert.equal(scenarioForConditions({ purpose: '전시회 관람' }).id, 'field-trip')
  assert.match(recommendLooks(scenarioConditions('interview'))[0].reason, /면접/)
  assert.match(recommendLooks(scenarioConditions('field-trip'))[0].reason, /전시회 관람/)
})

test('각 시나리오의 A/B 기본 실험은 한 변수만 변경한다', () => {
  for (const scenario of SCENARIOS) {
    const { a, b } = defaultLabConditions(scenario.conditions)
    const comparison = compareLook(a, b, 0)
    assert.equal(isControlledExperiment(comparison), true)
    assert.equal(a.purpose, scenarioById(scenario.id).conditions.purpose)
  }
})

test('다른 시나리오의 이력과 재선택 직후의 예전 실험을 보드 완료 근거로 사용하지 않는다', () => {
  const project = createProject()
  Object.assign(project.lab, {
    observation: '작품전 관찰 원문', changedDetail: '하의', maintainedDetail: '겉옷',
    interpretation: '배송 동작을 고려했다.', expectedEffect: 'B가 적합', needsTest: '계단 확인',
  })
  const presentation = saveLabSnapshot(project, '2026-12-01T00:00:00.000Z')
  project.lab.history = [presentation]
  project.completedSteps = ['first-fit', 'lab']
  project.conditions = scenarioConditions('interview')
  assert.equal(labEvidence(project).saved, false)
  assert.ok(finalBoardGaps(project).some(([stage]) => stage === 'lab'))
  assert.doesNotMatch(styleBoard(project), /작품전 관찰 원문/)

  Object.assign(project.lab, defaultLabConditions(project.conditions), { observation: '면접 관찰 원문' })
  const interview = saveLabSnapshot(project, '2026-12-02T00:00:00.000Z')
  project.lab.history.unshift(interview)
  assert.equal(labEvidence(project).timestamp, interview.timestamp)
  assert.match(styleBoard(project), /면접 관찰 원문/)
  project.conditions = scenarioConditions('field-trip')
  assert.doesNotMatch(styleBoard(project), /면접 관찰 원문/)
  project.conditions = scenarioConditions('presentation')
  project.completedSteps = ['first-fit']
  assert.ok(finalBoardGaps(project).some(([stage]) => stage === 'lab'))
  assert.doesNotMatch(styleBoard(project), /작품전 관찰 원문/)
  assert.deepEqual(project.lab.history, [interview, presentation])
})
