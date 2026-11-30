import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultLabConditions, labConditions, labEvidence, readLabSnapshot, saveLabSnapshot } from '../src/fitLab.js'
import { createProject } from '../src/projectStore.js'
import { compareLook } from '../src/recommendation.js'

test('잠긴 기본 모드에서는 확장 실험의 기존 값과 관계없이 다섯 통제 변수가 동일하다', () => {
  const project = createProject()
  project.lab.b.weather = '비 오는 날'
  project.lab.b.fit = '오버핏'
  assert.deepEqual(labConditions(project.lab), defaultLabConditions())
  project.lab.unlocked = true
  assert.equal(labConditions(project.lab).b.weather, '비 오는 날')
  assert.equal(saveLabSnapshot(project).comparison.controlled, false)
  project.lab.unlocked = false
  assert.equal(saveLabSnapshot(project).comparison.controlled, true)
})

test('세 룩 모두 A/B에서 자기 순번의 룩을 비교하며 같은 입력에 같은 결과를 낸다', () => {
  const { a, b } = defaultLabConditions()
  const expectedChanges = [['bottom'], ['bottom', 'shoes'], ['bottom', 'shoes']]
  for (const index of [0, 1, 2]) {
    const comparison = compareLook(a, b, index)
    assert.equal(comparison.a.id, comparison.b.id)
    assert.equal(comparison.a.number, `LOOK 0${index + 1}`)
    assert.deepEqual(comparison.rows.filter(row => row.changed).map(row => row.key), expectedChanges[index])
    assert.equal(comparison.styleRows.every(row => !row.changed), true)
    assert.deepEqual(comparison, compareLook({ ...a }, { ...b }, index))
  }
})

test('확장 실험에서 여러 통제 변수와 추천 실루엣·색의 변화를 검출한다', () => {
  const { a, b } = defaultLabConditions()
  const comparison = compareLook(a, { ...b, purpose: '면접', weather: '비 오는 날', activity: '야외 활동', fit: '오버핏', color: '모노톤' }, 0)
  assert.equal(comparison.controlled, false)
  assert.deepEqual(comparison.uncontrolled, ['purpose', 'weather', 'activity', 'fit', 'color'])
  assert.ok(comparison.rows.find(row => row.key === 'outer').changed)
  assert.ok(comparison.styleRows.every(row => row.changed))
})

test('저장본은 학생 예측·관찰·해석과 시스템 추천을 구분하며 나중에 수정한 초안에 영향받지 않는다', () => {
  const project = createProject()
  project.savedPrediction = { prediction: '밑단이 올라간다', predictionReason: '신발 위에서 움직인다' }
  project.lab.observation = '하의 문구가 달라졌다'
  project.lab.interpretation = '걷는 시간과 관련이 있다'
  const saved = saveLabSnapshot(project, '2026-01-01T00:00:00.000Z')
  project.lab.history.push(structuredClone(saved))
  project.lab.observation = '편집 중인 메모'
  project.lab.interpretation = '편집 중인 해석'
  project.lab.b.walkMinutes = 85
  project.savedPrediction.prediction = '새 문장'
  const restored = labEvidence(project)
  assert.equal(restored.b.walkMinutes, 60)
  assert.equal(restored.prediction.prediction, '밑단이 올라간다')
  assert.equal(restored.observation.observation, '하의 문구가 달라졌다')
  assert.equal(restored.interpretation.interpretation, '걷는 시간과 관련이 있다')
  assert.match(restored.comparison.b.reason, /60분/)
  const historical = structuredClone(saved)
  historical.comparison.b.reason = '저장 당시 설명'
  assert.equal(readLabSnapshot(historical).comparison.b.reason, '저장 당시 설명')
})

test('탐색 기록이 나중에 저장되어도 보드는 마지막 통제 실험을 사용하고 옛 기록을 계속 읽는다', () => {
  const project = createProject()
  const legacy = { ...defaultLabConditions(), selectedLook: 0, notes: { observation: '이전 관찰' } }
  project.lab.unlocked = true
  project.lab.b.weather = '비 오는 날'
  project.lab.history = [saveLabSnapshot(project), legacy]
  const evidence = labEvidence(project)
  assert.equal(evidence.olderControlled, true)
  assert.equal(evidence.notes.observation, '이전 관찰')
  assert.equal(evidence.reconstructed, true)
  assert.equal(evidence.prediction, undefined)
})
