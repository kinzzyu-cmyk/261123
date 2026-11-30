import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CONDITIONS, compareConditions, compareLook, recommendLooks } from '../src/recommendation.js'

test('동일한 입력에는 동일한 세 가지 추천을 반환한다', () => {
  const first = recommendLooks(DEFAULT_CONDITIONS)
  const second = recommendLooks({ ...DEFAULT_CONDITIONS })
  assert.equal(first.length, 3)
  assert.deepEqual(first, second)
})

test('10분과 60분 비교에서 LOOK 01 하의만 달라지고 재킷과 로퍼는 유지된다', () => {
  const a = { ...DEFAULT_CONDITIONS, walkMinutes: 10 }
  const b = { ...DEFAULT_CONDITIONS, walkMinutes: 60 }
  const comparison = compareLook(a, b, 0)
  assert.equal(comparison.controlled, true)
  assert.equal(comparison.a.items.outer, comparison.b.items.outer)
  assert.equal(comparison.a.items.shoes, comparison.b.items.shoes)
  assert.notEqual(comparison.a.items.bottom, comparison.b.items.bottom)
  assert.match(comparison.b.items.bottom, /조금 짧은/)
})

test('걷기 외 변수가 달라지면 통제 실패를 알린다', () => {
  const result = compareConditions(DEFAULT_CONDITIONS, { ...DEFAULT_CONDITIONS, walkMinutes: 60, weather: '비 오는 날' })
  assert.equal(result.controlled, false)
  assert.deepEqual(result.uncontrolled, ['weather'])
})

test('서로 다른 룩을 섞지 않고 선택한 같은 순번만 비교한다', () => {
  const result = compareLook(DEFAULT_CONDITIONS, { ...DEFAULT_CONDITIONS, walkMinutes: 60 }, 2)
  assert.equal(result.a.number, 'LOOK 03')
  assert.equal(result.b.number, 'LOOK 03')
})

test('45분 경계의 양쪽에서 LOOK 01 기장 규칙을 구분한다', () => {
  const [short] = recommendLooks({ ...DEFAULT_CONDITIONS, walkMinutes: 44 })
  const [long] = recommendLooks({ ...DEFAULT_CONDITIONS, walkMinutes: 45 })
  assert.match(short.items.bottom, /윗선에 닿는/)
  assert.match(long.items.bottom, /윗선보다 조금 짧은/)
})

test('TPO, 날씨, 핏, 색상이 각각 추천 근거 또는 상세 구성에 반영된다', () => {
  const [look] = recommendLooks({ purpose: '면접', weather: '비 오는 날', fit: '슬림핏', color: '모노톤' })
  assert.match(look.items.outer, /발수 소재.*싱글브레스트 재킷/)
  assert.match(look.silhouette, /슬림핏/)
  assert.match(look.reason, /면접/)
  assert.deepEqual(look.colors, ['차콜', '오프화이트'])
})
