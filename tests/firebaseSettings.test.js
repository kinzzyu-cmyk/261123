import test from 'node:test'
import assert from 'node:assert/strict'
import { firebaseSettings } from '../src/firebaseSettings.js'

const valid = {
  VITE_FIREBASE_API_KEY: 'test-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'fixture.invalid',
  VITE_FIREBASE_PROJECT_ID: 'fixture',
  VITE_FIREBASE_STORAGE_BUCKET: 'fixture.invalid',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: 'test-app',
}

test('기존 Firebase 설정만 있는 환경에서 로그인을 활성화한다', () => {
  assert.equal(firebaseSettings(valid).enabled, true)
  assert.deepEqual(firebaseSettings(valid).missing, [])
  assert.equal(firebaseSettings({ ...valid, VITE_TODAYS_FIT_GOOGLE_AUTH: 'false' }).enabled, false)
  assert.equal(firebaseSettings({ ...valid, VITE_FIREBASE_STORAGE_BUCKET: '' }).enabled, true)
})

test('빈 값과 예시 환경변수는 로그인 기능을 활성화하지 않는다', () => {
  const result = firebaseSettings({ ...valid, VITE_FIREBASE_API_KEY: '  YOUR_FIREBASE_API_KEY ', VITE_TODAYS_FIT_GOOGLE_AUTH: 'true' })
  assert.equal(result.enabled, false)
  assert.deepEqual(result.missing, ['VITE_FIREBASE_API_KEY'])
  assert.equal(firebaseSettings({}).enabled, false)
})
