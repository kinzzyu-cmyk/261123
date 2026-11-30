import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { cert, deleteApp, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { createHandler } from '../netlify/functions/fit-lms.mjs'
import { createDemoSession } from '../src/demo.js'
import { saveLabSnapshot } from '../src/fitLab.js'

const projectId = 'demo-todays-fit'
const storageBucket = projectId + '.appspot.com'
for (const name of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  assert.match(process.env[name] ?? '', /^127\.0\.0\.1:\d+$/, `${name} must point to a local emulator.`)
}
const privateKey = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey
const credential = cert({ projectId, privateKey, clientEmail: `emulator@${projectId}.iam.gserviceaccount.com` })
const app = initializeApp({ projectId, storageBucket, credential }, 'fit-lms-integration')
const db = getFirestore(app)
const adminAuth = getAuth(app)
const handler = createHandler(() => ({ db, auth: adminAuth, bucket: getStorage(app).bucket(), pepper: 'emulator-test-pepper-with-32-characters' }))
const runId = randomBytes(4).toString('hex').toUpperCase()
const authURL = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:`
const ruleURL = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${projectId}/databases/(default)/documents/`
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64')
const fileId = randomBytes(16).toString('hex')

async function auth(action, data) {
  const res = await fetch(authURL + action + '?key=local-testing', {
    method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' },
  })
  const body = await res.json()
  assert.equal(res.status, 200, JSON.stringify(body.error ?? {}))
  return body
}
async function google(alias) {
  return auth('signInWithIdp', {
    requestUri: 'http://localhost', returnSecureToken: true,
    postBody: new URLSearchParams({
      providerId: 'google.com',
      id_token: JSON.stringify({ sub: alias + runId, email: `${alias}${runId}@example.test`, email_verified: true }),
    }).toString(),
  })
}
async function call(action, token, data = {}, status = 200, bytes, mime) {
  const url = new URL('http://localhost/.netlify/functions/fit-lms')
  url.search = new URLSearchParams({ action, ...(bytes ? data : {}) })
  const res = await handler(new Request(url, {
    method: 'POST', body: bytes ?? JSON.stringify(data), headers: {
      'Content-Type': mime ?? 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
  }), { ip: '127.0.0.1' })
  if (!res.ok) {
    const body = await res.json()
    assert.equal(res.status, status, `${action} ${body.error}`)
    return body
  }
  assert.equal(res.status, status, action)
  return action === 'asset.get' ? Buffer.from(await res.arrayBuffer()) : res.json()
}
const rule = (path, token, status, method = 'GET') => fetch(ruleURL + path, {
  method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  ...(method === 'PATCH' ? { body: JSON.stringify({ fields: { status: { stringValue: 'completed' } } }) } : {}),
}).then(res => assert.equal(res.status, status, `${method} rule ${path}`))

async function signIn(pinRecord) {
  const { token } = await call('login', null, { code: pinRecord.studentCode, pin: pinRecord.pin })
  return (await auth('signInWithCustomToken', { token, returnSecureToken: true })).idToken
}

try {
  const [teacher, outsider, secondTeacher] = await Promise.all([google('teacher'), google('outsider'), google('second')])
  await Promise.all([teacher, secondTeacher].map(user => db.collection('todaysFitTeacherRoles').doc(user.localId).set({ active: true })))
  const T = teacher.idToken
  assert.equal((await call('session', T)).role, 'teacher')
  await call('session', outsider.idToken, {}, 403)
  const { id: classId } = await call('classes.create', T, { name: '전공심화동아리 · 테스트', prefix: runId })
  assert.equal((await call('classes.list', secondTeacher.idToken)).length, 0)
  await call('classes.records', secondTeacher.idToken, { classId }, 403)
  const { results } = await call('students.register', T, { classId, students: [{ alias: '학생A', grade: 2 }, { alias: '학생B', grade: 2 }] })
  assert.equal(results.length, 2)
  const [recordA, recordB] = results
  assert.match(recordA.pin, /^\d{12}$/)
  const issued = await Promise.all(results.map(async record => {
    const mapping = (await db.collection('todaysFitCredentials').doc(record.studentCode).get()).data()
    const registered = await adminAuth.getUser(mapping.uid)
    assert.match(registered.uid, /^fit-[a-f0-9]{32}$/)
    assert.equal(registered.email, undefined)
    assert.equal(typeof mapping.digest, 'string')
    assert.notEqual(mapping.digest, record.pin)
    return registered
  }))
  await call('students.register', secondTeacher.idToken, { classId, students: [{ code: recordA.studentCode, grade: 2 }] }, 403)
  const duplicateCode = await call('students.register', T, { classId, students: [{ code: recordA.studentCode, grade: 2 }] })
  assert.match(duplicateCode.results[0].error, /이미 발급된/)
  assert.ok(await adminAuth.getUser(issued[0].uid))
  const loginFailure = await call('login', null, { code: recordA.studentCode, pin: '000000000000' }, 401)
  assert.deepEqual(loginFailure, await call('login', null, { code: `FIT-${runId}-404`, pin: '000000000000' }, 401))
  const studentCredentials = await Promise.all(results.map(async record => {
    const { token } = await call('login', null, { code: record.studentCode.toLowerCase(), pin: record.pin })
    return auth('signInWithCustomToken', { token, returnSecureToken: true })
  }))
  const [{ idToken: A }, { idToken: B }] = studentCredentials
  assert.deepEqual(await Promise.all(studentCredentials.map(async item => (await adminAuth.verifyIdToken(item.idToken)).uid)), issued.map(item => item.uid))
  const refreshed = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/securetoken.googleapis.com/v1/token?key=local-testing`, {
    method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: studentCredentials[0].refreshToken }),
  })
  assert.equal(refreshed.status, 200)
  assert.equal((await call('session', (await refreshed.json()).id_token)).uid, issued[0].uid)
  const [a, b] = await Promise.all([call('projects.open', A), call('projects.open', B)])
  const project = a.project.id
  const scope = { projectId: project }
  const path = 'todaysFitProjects/' + project
  await call('classes.records', A, { classId }, 403)
  await call('projects.detail', B, scope, 403)
  await call('projects.detail', secondTeacher.idToken, scope, 403)
  await Promise.all([rule(path, null, 403), rule(path, A, 200), rule(path, B, 403), rule(path, T, 200), rule(path, outsider.idToken, 403),
    rule(path, A, 403, 'PATCH'), rule('todaysFitCredentials/' + recordA.studentCode, T, 403)])
  console.log('통과 · Google 에뮬레이터 교사 역할·담당 학급, 두 학생 PIN/Custom Token, Firebase Rules 격리')

  await call('asset.upload', A, { ...scope, fileId }, 400, Buffer.from('bad image'), 'image/png')
  await call('asset.upload', A, { ...scope, fileId }, 200, png, 'image/png')
  assert.deepEqual(await call('asset.get', T, { ...scope, fileId }), png)
  await call('asset.get', B, { ...scope, fileId }, 403)
  const storagePath = encodeURIComponent(`todays-fit/${a.project.ownerUid}/${project}/works/${fileId}`)
  const publicObject = await fetch(`http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${storageBucket}/o/${storagePath}?alt=media`)
  assert.equal(publicObject.status, 403)
  console.log('통과 · PNG 업로드, 담당 교사 조회, 학생 교차 접근 및 Storage 직접 조회 차단')

  const draft = createDemoSession().workspace.active
  draft.firstFit.imageId = fileId
  draft.savedPrediction = { prediction: draft.firstFit.prediction, predictionReason: draft.firstFit.predictionReason }
  draft.recommendationGenerated = true
  draft.recommendedConditions = { ...draft.conditions }
  draft.lab.history = [saveLabSnapshot(draft)]
  draft.studio.works[0].imageId = fileId
  draft.studio.replacements = { outer: draft.studio.works[0].id }
  draft.studio.replaceReason = '발표용 어깨선을 유지하며 상하 비례를 조정한다.'
  draft.studio.imageId = fileId
  draft.completedSteps = ['brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'board']
  draft.lastRoute = 'lab'
  const firstWrite = await call('projects.save', A, { ...scope, expectedRevision: 0, draft })
  await call('projects.save', A, { ...scope, expectedRevision: 0, draft }, 409)
  const A2 = await signIn(recordA)
  const resumed = await call('projects.open', A2)
  assert.equal(resumed.project.currentStage, 'lab')
  assert.equal(resumed.project.progress, 100)
  assert.ok(typeof resumed.project.updatedAt === 'string')
  assert.deepEqual(resumed.draft.savedPrediction, draft.savedPrediction)
  assert.equal(resumed.draft.lab.history[0].observation.observation, draft.lab.observation)
  assert.equal(resumed.draft.lab.history[0].comparison.controlled, true)
  assert.equal(resumed.stageData.recommendation.recommendations.length, 3)
  assert.equal((await call('projects.detail', B, { projectId: b.project.id })).draft.brief.impression, '')
  const roster = await call('classes.records', T, { classId })
  assert.equal(roster.students.length, 2)
  assert.ok(roster.projects.some(p => p.ownerUid === a.project.ownerUid && p.progress === 100))
  const v1 = await call('projects.submit', A2, { ...scope, expectedRevision: firstWrite.revision, draft })
  assert.equal(v1.submissionVersion, 1)
  assert.equal((await call('classes.gallery', T, { classId }))[0].imageId, fileId)
  console.log('통과 · 서버 타임스탬프, 단계별 저장, 저장 충돌, 재로그인, 교사 현황, 보드 첫 제출')

  const feedback = { ...scope, stageId: 'lab', feedbackType: '수정 요청', title: '기장 검토', feedbackText: '재킷의 발표 인상을 설명하세요.', revisionRequested: true, resubmitRequired: true }
  await call('feedback.write', B, feedback, 403)
  const { feedbackId } = await call('feedback.write', T, feedback)
  await call('feedback.write', T, { ...feedback, feedbackId, title: '기장과 재킷 검토' })
  assert.equal((await call('feedback.history', T, { ...scope, feedbackId }))[0].title, '기장 검토')
  const inbox = await call('projects.inbox', A, scope)
  assert.equal(inbox.project.status, 'revision_requested')
  assert.equal(inbox.feedback[0].readAt, null)
  await call('feedback.read', B, { ...scope, feedbackId }, 403)
  await call('feedback.read', A, { ...scope, feedbackId })
  await call('feedback.respond', A, { ...scope, feedbackId, insight: '발표 인상과 밑단을 구분했다.', adoption: '반영', reason: '요구 조건을 명료하게 설명한다.', imageId: fileId })
  const afterFeedback = await call('projects.inbox', A2, scope)
  assert.ok(afterFeedback.feedback[0].readAt)
  assert.equal(afterFeedback.feedback[0].response.imageId, fileId)
  assert.equal(afterFeedback.feedback[0].feedbackText, feedback.feedbackText)
  assert.deepEqual((await call('projects.inbox', B, { projectId: b.project.id })).feedback, [])
  draft.studio.replaceReason = '수정 · 발표에서 단정한 어깨선을 강조하고 이동 시 재킷 밑단을 확인한다.'
  const v2 = await call('projects.submit', A2, { ...scope, expectedRevision: afterFeedback.project.revision, draft })
  assert.equal(v2.status, 'resubmitted')
  assert.equal(v2.submissionVersion, 2)
  const versions = await Promise.all(['1', '2'].map(version => call('projects.version', T, { ...scope, version })))
  assert.notEqual(versions[0].draft.studio.replaceReason, versions[1].draft.studio.replaceReason)
  const assessment = { ...scope, levels: Array.from({ length: 4 }, () => ({ level: 4, rationale: '관찰과 해석이 근거에 연결된다.' })), finalFeedback: '작품 운반 동작을 시험하세요.' }
  await call('assessments.write', T, assessment)
  assert.equal((await call('projects.inbox', A, scope)).assessment, null)
  await rule(path + '/assessments/draft', A, 403)
  await call('assessments.write', T, { ...assessment, publish: true })
  assert.equal((await call('projects.inbox', A, scope)).assessment.submissionVersion, 2)
  await rule(path + '/assessments/current', A, 200)
  await rule(path + '/assessments/current', B, 403)
  console.log('통과 · 피드백 편집 이력·읽음·응답, 학생별 알림, 제출 버전, 평가 초안과 공개')

  const { pin } = await call('students.manage', T, { uid: a.project.ownerUid, operation: 'reset' })
  await call('session', A, {}, 403)
  await call('login', null, { code: recordA.studentCode, pin: recordA.pin }, 401)
  const renewed = await signIn({ ...recordA, pin })
  await call('students.manage', T, { uid: a.project.ownerUid, operation: 'disable' })
  await call('session', renewed, {}, 403)
  await rule(path, renewed, 403)
  await adminAuth.updateUser(issued[1].uid, { disabled: true })
  assert.deepEqual(await call('login', null, { code: recordB.studentCode, pin: recordB.pin }, 401), loginFailure)
  await adminAuth.deleteUser(issued[1].uid)
  assert.deepEqual(await call('login', null, { code: recordB.studentCode, pin: recordB.pin }, 401), loginFailure)
  await assert.rejects(adminAuth.getUser(issued[1].uid), { code: 'auth/user-not-found' })
  for (let attempt = 0; attempt < 7; attempt++) await call('login', null, { code: `FIT-${runId}-404`, pin: '000000000000' }, 401)
  await call('login', null, { code: `FIT-${runId}-404`, pin: '000000000000' }, 429)
  console.log('통과 · PIN 재발급 후 이전 세션 차단, LMS·Auth 비활성 및 삭제된 UID 로그인 거부, 로그인 시도 제한')
} finally {
  await db.terminate()
  await deleteApp(app)
}
