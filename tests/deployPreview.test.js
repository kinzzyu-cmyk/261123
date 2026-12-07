import test from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../netlify/functions/fit-lms.mjs'
import { loginPanel } from '../src/lms/views.js'

test('Deploy Preview shows both login screens with credential entry disabled', () => {
  const student = loginPanel({ state: 'preview' })
  assert.match(student, /name="code"[^>]* disabled/)
  assert.match(student, /name="pin"[^>]* disabled/)
  assert.match(student, /href="\?demo=1#brief"/)
  assert.match(loginPanel({ state: 'preview', teacher: true }), /id="teacher-login-panel"[^>]* disabled/)
})

test('Deploy Preview rejects LMS requests before opening Firebase services', async () => {
  let initialized = false
  const handler = createHandler(() => { initialized = true }, { preview: true })
  for (const [action, authorization, expected] of [
    ['session', '', 401],
    ['login', '', 403],
    ['projects.save', 'Bearer preview-test', 403],
    ['assessments.write', 'Bearer preview-test', 403],
  ]) {
    const response = await handler(new Request('https://preview.example.test/.netlify/functions/fit-lms?action=' + action, {
      method: 'POST', headers: { authorization }, body: '{}',
    }))
    assert.equal(response.status, expected, action)
  }
  assert.equal(initialized, false)
})
