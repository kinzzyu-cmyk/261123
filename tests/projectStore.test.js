import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { archiveActive, imageSignatureMatches, loadWorkspace, resetActive, saveWorkspace, STORAGE_KEY, validateImage, WorkspaceConflict } from '../src/projectStore.js'

afterEach(() => { delete globalThis.localStorage })

test('기존 저장 키를 유지하고 새 프로젝트의 보관본을 별도로 남긴다', () => {
  const values = new Map([['studentActivities', 'legacy']])
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: values.set.bind(values) }
  const workspace = loadWorkspace()
  workspace.active.learner.code = 'FD2-07'
  saveWorkspace(workspace)
  assert.equal(loadWorkspace().active.learner.code, 'FD2-07')
  archiveActive(workspace)
  assert.equal(loadWorkspace().archived[0].learner.code, 'FD2-07')
  workspace.active.learner.code = 'draft'
  resetActive(workspace)
  assert.equal(loadWorkspace().active.learner.code, '')
  assert.equal(loadWorkspace().archived[0].learner.code, 'draft')
  assert.equal(values.get('studentActivities'), 'legacy')
  assert.ok(values.has(STORAGE_KEY))
})

test('먼저 저장된 다른 탭과 손상된 기록을 덮어쓰지 않는다', () => {
  const values = new Map()
  globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: values.set.bind(values) }
  const first = loadWorkspace()
  const second = loadWorkspace()
  first.active.learner.code = 'FD2-07'
  saveWorkspace(first)
  assert.throws(() => saveWorkspace(second), WorkspaceConflict)
  assert.equal(loadWorkspace().active.learner.code, 'FD2-07')
  values.set(STORAGE_KEY, '{unreadable')
  const recovered = loadWorkspace()
  assert.throws(() => resetActive(recovered), WorkspaceConflict)
  assert.equal(values.get(STORAGE_KEY), '{unreadable')
})

test('미리보기 전 파일 서명을 확인한다', async () => {
  const declaredPng = { type: 'image/png' }
  assert.equal(await imageSignatureMatches(new File(['text'], 'fake.png', declaredPng)), false)
  assert.equal(await imageSignatureMatches(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'valid.png', declaredPng)), true)
})

test('이미지는 JPG, PNG, WebP로 한정하고 파일당 5MB를 검사한다', () => {
  assert.equal(validateImage({ type: 'image/jpeg', size: 5 * 1024 * 1024 }), '')
  assert.match(validateImage({ type: 'image/webp', size: 5 * 1024 * 1024 + 1 }), /5MB/)
  assert.match(validateImage({ type: 'image/svg+xml', size: 120 }), /JPG, PNG, WebP/)
  assert.match(validateImage(null), /선택/)
})
