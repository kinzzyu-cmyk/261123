import test from 'node:test'
import assert from 'node:assert/strict'
import { createDemoSession } from '../src/demo.js'
import { saveLabSnapshot } from '../src/fitLab.js'
import { recommendLooks } from '../src/recommendation.js'

test('가상 프로젝트는 수업용 조건, 작품과 피드백을 제공하고 실제 체험 단계는 비워 둔다', async () => {
  const demo = createDemoSession()
  const project = demo.workspace.active
  assert.equal(project.learner.code, 'DEMO')
  assert.equal(project.conditions.purpose, '학교 작품전 발표')
  assert.equal(project.conditions.weather, '선선한 날')
  assert.deepEqual(project.completedSteps, [])
  assert.equal(project.recommendationGenerated, false)
  assert.deepEqual(project.studio.replacements, {})
  assert.equal(project.studio.replaceReason, '')
  assert.ok(project.review.peerGood)
  assert.equal((await demo.getImage(project.studio.works[0].imageId)).type, 'image/svg+xml')
  assert.equal(recommendLooks(project.conditions).length, 3)
  const { a, b, comparison } = saveLabSnapshot(project)
  assert.deepEqual([a.walkMinutes, b.walkMinutes], [10, 60])
  assert.equal(comparison.controlled, true)
  assert.deepEqual(comparison.rows.filter(row => row.changed).map(row => row.key), ['bottom'])
})

test('데모 탭마다 본문·작품·업로드 저장소가 독립되어 있다', async () => {
  const first = createDemoSession()
  const second = createDemoSession()
  first.workspace.active.studio.works[0].title = '체험 중 변경'
  first.workspace.active.studio.replaceReason = '체험 중 작성'
  await first.putImage('demo-upload', new Blob(['demo']))
  first.saveBoard(['board'])
  assert.notEqual(second.workspace.active.studio.works[0].title, '체험 중 변경')
  assert.equal(second.workspace.active.studio.replaceReason, '')
  assert.deepEqual(second.workspace.active.completedSteps, [])
  assert.equal(second.workspace.archived.length, 0)
  assert.equal(await second.getImage('demo-upload'), null)
})
