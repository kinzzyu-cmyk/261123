import assert from 'node:assert/strict'
import test from 'node:test'
import { saveLabSnapshot } from '../src/fitLab.js'
import { compareSubmissions, feedbackForVersions, submissionLabel, versionComparison } from '../src/lms/versionComparison.js'
import { createProject } from '../src/projectStore.js'

const version = (number, draft) => ({ version: number, submittedAt: '2026-12-05T03:00:00Z', draft })

test('같은 학습 항목을 맞춰 변경, 추가, 삭제, 유지를 구분하고 집계한다', () => {
  const before = createProject()
  before.brief = { impression: '정돈된\n인상', problem: '긴 밑단', presentation: '직접 발표' }
  const after = structuredClone(before)
  after.brief = { impression: '정돈된\r\n인상', problem: '짧은 재킷', movement: '계단에서 걷기' }
  const changes = compareSubmissions(version(1, before), version(3, after))
  const brief = changes.groups.find(group => group.stage === 'brief').rows
  assert.deepEqual(brief.map(row => row.status), ['unchanged', 'changed', 'removed', 'added'])
  assert.deepEqual(brief[1].values, ['긴 밑단', '짧은 재킷'])
  assert.deepEqual(brief[2].values, ['직접 발표', null])
  assert.deepEqual(brief[3].values, [null, '계단에서 걷기'])
  assert.deepEqual({ ...changes.counts, unchanged: 0 }, { changed: 1, added: 1, removed: 1, unchanged: 0 })
  assert.equal(changes.counts.unchanged, changes.groups.flatMap(group => group.rows).filter(row => row.status === 'unchanged').length)
  assert.equal(submissionLabel(version(1, before)), 'Version 1 · 최초 제출')
  assert.equal(submissionLabel(version(3, after)), 'Version 3 · 재제출')
})

test('새 A/B 기록이 앞에 추가되어도 저장 시각이 같은 실험끼리 비교한다', () => {
  const before = createProject()
  before.lab.observation = '계단에서 밑단이 닿음'
  const original = saveLabSnapshot(before, '2026-12-04T09:00:00Z')
  before.lab.history = [original]
  const after = structuredClone(before)
  after.lab.observation = '평지에서 자유로운 보폭'
  after.lab.history.unshift(saveLabSnapshot(after, '2026-12-05T09:00:00Z'))
  const experiments = compareSubmissions(version(1, before), version(2, after)).groups.filter(group => group.stage === 'lab')
  assert.equal(experiments.length, 2)
  assert.ok(experiments[0].rows.every(row => row.status === 'unchanged'))
  assert.ok(experiments[1].rows.every(row => row.status === 'added'))
  assert.deepEqual(experiments[0].rows.find(row => row.label === '걷는 시간(분)').values, [{ pair: [10, 60] }, { pair: [10, 60] }])
})

test('제출 버전 비교는 단일 표에 저장된 학생 텍스트와 이미지 참조를 안전하게 렌더링한다', () => {
  const before = createProject()
  const after = structuredClone(before)
  after.firstFit.top = '<em>학생 원문</em>\n상의'
  after.firstFit.imageId = 'local-test-image'
  const output = versionComparison(version(1, before), version(2, after))
  assert.equal((output.match(/<table/g) ?? []).length, 1)
  assert.equal((output.match(/data-version-stage=/g) ?? []).length, 7)
  assert.match(output, /&lt;em&gt;학생 원문&lt;\/em&gt;\n상의/)
  assert.doesNotMatch(output, /<em>|style-board/)
  assert.match(output, /data-image="local-test-image"/)
  assert.match(output, /data-version-status="added"/)
})

test('피드백은 선택한 버전 범위와 버전 정보가 없는 기존 기록을 표시한다', () => {
  const feedback = [undefined, 0, 1, 2, 3, 4].map(submissionVersion => ({ submissionVersion }))
  assert.deepEqual(feedbackForVersions(feedback, { version: 3 }, { version: 1 }).map(item => item.submissionVersion), [undefined, 0, 1, 2, 3])
})

test('요청 버전이 비교 범위보다 이전이어도 범위 안에서 충족된 요청은 표시한다', () => {
  const fulfilled = { submissionVersion: 1, resubmittedVersion: 3 }
  const earlier = { submissionVersion: 1, resubmittedVersion: 2 }
  assert.deepEqual(feedbackForVersions([fulfilled, earlier], { version: 3 }, { version: 4 }), [fulfilled])
})
