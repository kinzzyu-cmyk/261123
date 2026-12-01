import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { cert, deleteApp, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { deleteApp as deleteClientApp, initializeApp as initializeClientApp } from 'firebase/app'
import { connectFirestoreEmulator, doc, getDoc, getFirestore as getClientFirestore } from 'firebase/firestore'
import localHandler, { createHandler } from '../netlify/functions/fit-lms.mjs'
import { createDemoSession } from '../src/demo.js'
import { saveLabSnapshot } from '../src/fitLab.js'
import { parseStudentCsv } from '../src/lms/views.js'
import { startPackagedFunction } from './netlify-package-runner.mjs'

const projectId = 'demo-todays-fit'
const withStorage = Boolean(process.env.FIREBASE_STORAGE_EMULATOR_HOST)
const storageBucket = projectId + '.appspot.com'
const hosts = ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', ...(withStorage ? ['FIREBASE_STORAGE_EMULATOR_HOST'] : [])]
for (const name of hosts) {
  assert.match(process.env[name] ?? '', /^127\.0\.0\.1:\d+$/, `${name} must point to a local emulator.`)
}
const privateKey = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey
const clientEmail = `emulator@${projectId}.iam.gserviceaccount.com`
const credential = cert({ projectId, privateKey, clientEmail })
const app = initializeApp({ projectId, credential }, 'fit-lms-integration')
const db = getFirestore(app)
const adminAuth = getAuth(app)
const pepper = randomBytes(32).toString('hex')
Object.assign(process.env, {
  FIT_FIREBASE_PROJECT_ID: projectId,
  FIT_FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: projectId, client_email: clientEmail, private_key: privateKey }),
  FIT_PIN_PEPPER: pepper,
})
if (withStorage) process.env.FIT_FIREBASE_STORAGE_BUCKET = storageBucket
else delete process.env.FIT_FIREBASE_STORAGE_BUCKET
const packaged = process.argv[2] ? startPackagedFunction(process.argv[2]) : null
const handler = packaged?.invoke ?? localHandler
const runId = randomBytes(4).toString('hex').toUpperCase()
const authURL = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:`
const ruleURL = `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1/projects/${projectId}/databases/(default)/documents/`
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64')
const fileId = randomBytes(16).toString('hex')
const imageRef = withStorage ? fileId : 'local-' + fileId
const requestedStudents = parseStudentCsv(['studentCode,displayName', ...Array.from({ length: 40 }, (_, index) => {
  const suffix = index.toString(36).padStart(2, '0').toUpperCase()
  return `FIT-${runId.slice(0, 2)}${suffix},테스트 학생 ${index + 1}`
})].join('\r\n'))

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
async function call(action, token, data = {}, status = 200, bytes, mime, invoke = handler) {
  const url = new URL('http://localhost/.netlify/functions/fit-lms')
  url.search = new URLSearchParams({ action, ...(bytes ? data : {}) })
  const res = await invoke(new Request(url, {
    method: 'POST', body: bytes ?? JSON.stringify(data), headers: {
      'Content-Type': mime ?? 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
  }), { ip: '127.0.0.1' })
  if (!res.ok) {
    const body = await res.json()
    assert.ok([status].flat().includes(res.status), `${action}: HTTP ${res.status}, expected ${status}`)
    return body
  }
  assert.equal(res.status, status, action)
  return action === 'asset.get' ? Buffer.from(await res.arrayBuffer()) : res.json()
}
const rule = (path, token, status, method = 'GET') => fetch(ruleURL + path, {
  method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  ...(method === 'PATCH' ? { body: JSON.stringify({ fields: { status: { stringValue: 'completed' } } }) } : {}),
}).then(res => assert.equal(res.status, status, `${method} rule ${path}`))

async function legacyCreate(token, activityId, ownerUid, email, drawingUid, expected) {
  const string = stringValue => ({ stringValue })
  const integer = value => ({ integerValue: String(value) })
  const map = fields => ({ mapValue: { fields } })
  const fields = {
    user: map({ uid: string(ownerUid), name: string('가상 학생'), email: string(email) }),
    conversation: { arrayValue: { values: [map({ role: string('user'), content: string('테스트 대화') })] } },
    turnCount: integer(1),
    chatbotModel: string('test-model'),
    timing: map({}),
    drawing: map({
      storagePath: string(`student-drawings/${drawingUid}/${activityId}.png`),
      format: string('png'), contentType: string('image/png'), byteSize: integer(128),
      width: integer(64), height: integer(64),
    }),
    status: string('submitted'),
  }
  const response = await fetch(ruleURL.slice(0, -1) + ':commit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ writes: [{
      update: { name: `projects/${projectId}/databases/(default)/documents/studentActivities/${activityId}`, fields },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    }] }),
  })
  assert.equal(response.status, expected, `legacy create ${activityId}: ${expected}`)
}

async function signIn(pinRecord) {
  const { token } = await call('login', null, { code: pinRecord.studentCode, pin: pinRecord.pin })
  return (await auth('signInWithCustomToken', { token, returnSecureToken: true })).idToken
}

try {
  await call('session', null, {}, 401)
  const [teacher, outsider, secondTeacher, legacyTeacher] = await Promise.all(
    [google('teacher'), google('outsider'), google('second'), google('legacyteacher')],
  )
  await Promise.all([teacher, secondTeacher].map(user => db.collection('todaysFitTeacherRoles').doc(user.localId).set({ active: true })))
  const T = teacher.idToken
  const L = legacyTeacher.idToken
  await call('session', null, {}, 401, undefined, undefined, createHandler(() => {
    throw new Error('unauthenticated requests must not initialize Firebase')
  }))
  assert.equal((await call('session', T)).role, 'teacher')
  assert.equal((await call('session', T)).cloudImages, withStorage)
  await call('session', outsider.idToken, {}, 403)
  await call('session', L, {}, 403)
  const legacyRole = 'legacyTeacherRoles/' + legacyTeacher.localId
  await db.doc(legacyRole).set({ active: true })
  await db.doc('unknownCollection/test').set({ value: true })
  const legacyPath = 'studentActivities/' + runId
  const submitLegacy = (token, suffix, uid, drawingUid, expected) =>
    legacyCreate(token, runId + suffix, uid, outsider.email, drawingUid, expected)
  await submitLegacy(outsider.idToken, '', outsider.localId, outsider.localId, 200)
  // Exercise the Firebase JS SDK's Node gRPC transport with the same layout
  // used by the legacy dashboard's Firestore client.
  const clientApp = initializeClientApp({ projectId }, 'fit-legacy-' + runId)
  try {
    const clientDb = getClientFirestore(clientApp)
    connectFirestoreEmulator(clientDb, '127.0.0.1', Number(process.env.FIRESTORE_EMULATOR_HOST.split(':')[1]), {
      mockUserToken: outsider.idToken,
    })
    const record = await getDoc(doc(clientDb, legacyPath))
    assert.equal(record.data()?.user.uid, outsider.localId)
  } finally {
    await deleteClientApp(clientApp)
  }
  await submitLegacy(null, '-guest', outsider.localId, outsider.localId, 403)
  await submitLegacy(outsider.idToken, '-owner', teacher.localId, teacher.localId, 403)
  await submitLegacy(outsider.idToken, '-image', outsider.localId, teacher.localId, 403)
  await Promise.all([
    rule(legacyPath, outsider.idToken, 200), rule(legacyPath, L, 200),
    rule('studentActivities', L, 200), rule('studentActivities', outsider.idToken, 403),
    rule(legacyPath, T, 403), rule(legacyPath, null, 403), rule(legacyRole, L, 403),
    rule('unknownCollection/test', T, 403),
  ])
  await rule(legacyPath, outsider.idToken, 403, 'DELETE')
  await rule(legacyPath, L, 403, 'PATCH')
  await rule(legacyRole, outsider.idToken, 403, 'PATCH')
  await rule(legacyPath, L, 200, 'DELETE')
  console.log('통과 · 마음돌보기 본인 제출·조회, 관리자 목록·삭제, 소유자/그림 경로 위조 및 권한 문서 차단')
  const { id: classId } = await call('classes.create', T, { name: '전공심화동아리 · 테스트', prefix: runId })
  assert.equal((await call('classes.list', secondTeacher.idToken)).length, 0)
  await call('classes.records', secondTeacher.idToken, { classId }, 403)
  const checked = await call('students.check', T, { classId, students: requestedStudents })
  assert.equal(checked.results.length, 40)
  assert.ok(checked.results.every(record => record.available))
  const { results } = await call('students.register', T, { classId, students: requestedStudents })
  assert.equal(results.length, 40)
  assert.equal(new Set(results.map(record => record.pin)).size, 40)
  assert.deepEqual(results.map(record => record.studentCode), requestedStudents.map(student => student.code))
  const [recordA, recordB] = results
  const issued = await Promise.all(results.map(async record => {
    assert.match(record.pin, /^\d{12}$/)
    const mapping = (await db.collection('todaysFitCredentials').doc(record.studentCode).get()).data()
    const registered = await adminAuth.getUser(mapping.uid)
    assert.match(registered.uid, /^fit-[a-f0-9]{32}$/)
    assert.equal(registered.email, undefined)
    assert.equal(typeof mapping.digest, 'string')
    assert.notEqual(mapping.digest, record.pin)
    assert.equal(mapping.pin, undefined)
    return registered
  }))
  await call('students.register', secondTeacher.idToken, { classId, students: [{ code: recordA.studentCode, grade: 2 }] }, 403)
  const unusedCode = `FIT-${runId}-NEW`
  const duplicateCode = await call('students.register', T, { classId, students: [{ code: recordA.studentCode, grade: 2 }, { code: unusedCode, grade: 2 }] })
  assert.match(duplicateCode.results[0].error, /이미 발급된/)
  assert.equal((await db.collection('todaysFitCredentials').doc(unusedCode).get()).exists, false)
  assert.ok(await adminAuth.getUser(issued[0].uid))
  const loginFailure = await call('login', null, { code: recordA.studentCode, pin: '000000000000' }, 401)
  assert.deepEqual(loginFailure, await call('login', null, { code: `FIT-${runId}-404`, pin: '000000000000' }, 401))
  const studentCredentials = await Promise.all(results.map(async record => {
    const { token } = await call('login', null, { code: record.studentCode.toLowerCase(), pin: record.pin })
    return auth('signInWithCustomToken', { token, returnSecureToken: true })
  }))
  const [{ idToken: A }, { idToken: B }] = studentCredentials
  const { idToken: unversioned } = await auth('signInWithCustomToken', {
    token: await adminAuth.createCustomToken(issued[0].uid), returnSecureToken: true,
  })
  await call('session', unversioned, {}, 403)
  assert.deepEqual(await Promise.all(studentCredentials.map(async item => (await adminAuth.verifyIdToken(item.idToken)).uid)), issued.map(item => item.uid))
  const refreshed = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/securetoken.googleapis.com/v1/token?key=local-testing`, {
    method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: studentCredentials[0].refreshToken }),
  })
  assert.equal(refreshed.status, 200)
  assert.equal((await call('session', (await refreshed.json()).id_token)).uid, issued[0].uid)
  const opened = await Promise.all(studentCredentials.map(({ idToken }) => call('projects.open', idToken)))
  const [a, b] = opened
  const project = a.project.id
  const scope = { projectId: project }
  const path = 'todaysFitProjects/' + project
  await submitLegacy(A, '-fit', issued[0].uid, issued[0].uid, 403)
  await call('classes.records', A, { classId }, 403)
  await call('projects.detail', B, scope, 403)
  await call('projects.save', B, { ...scope, expectedRevision: 0, draft: {} }, 403)
  await call('projects.detail', secondTeacher.idToken, scope, 403)
  await call('students.check', A, { classId, students: requestedStudents }, 403)
  await call('students.manage', secondTeacher.idToken, { uid: issued[0].uid, operation: 'disable' }, 403)
  await call('assessments.write', secondTeacher.idToken, scope, 403)
  await Promise.all([rule(path, null, 403), rule(path, A, 200), rule(path, B, 403), rule(path, T, 200), rule(path, outsider.idToken, 403),
    rule(path, unversioned, 403), rule(path, L, 403),
    rule('todaysFitClasses/' + classId, T, 200), rule('todaysFitClasses/' + classId, secondTeacher.idToken, 403),
    rule('todaysFitUsers/' + issued[0].uid, A, 200), rule('todaysFitUsers/' + issued[0].uid, B, 403),
    rule('todaysFitProjects', B, 403), rule('todaysFitUsers', null, 403),
    rule('todaysFitCredentials/' + recordA.studentCode, T, 403), rule('todaysFitCredentials/' + recordA.studentCode, A, 403),
    rule('todaysFitCredentials', T, 403), rule('todaysFitTeacherRoles/' + teacher.localId, T, 403),
    rule('todaysFitLoginLimits', T, 403)])
  await rule(path, A, 403, 'PATCH')
  await rule(path, T, 403, 'PATCH')
  await rule('todaysFitTeacherRoles/' + teacher.localId, T, 403, 'PATCH')
  console.log('통과 · Google 에뮬레이터 교사 승인·학급 범위, 학생 40명 PIN/Custom Token, Firebase Rules 및 서버 교차 접근 차단')

  if (withStorage) {
    await call('asset.upload', A, { ...scope, fileId }, 400, Buffer.from('bad image'), 'image/png')
    await call('asset.upload', A, { ...scope, fileId }, 200, png, 'image/png')
    assert.deepEqual(await call('asset.get', T, { ...scope, fileId }), png)
    await call('asset.get', B, { ...scope, fileId }, 403)
    const storagePath = encodeURIComponent(`todays-fit/${a.project.ownerUid}/${project}/works/${fileId}`)
    const publicObject = await fetch(`http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${storageBucket}/o/${storagePath}?alt=media`)
    assert.equal(publicObject.status, 403)
    console.log('통과 · PNG 업로드, 담당 교사 조회 및 Storage 권한')
  } else {
    await call('asset.upload', A, { ...scope, fileId }, 501, png, 'image/png')
    await call('asset.get', T, { ...scope, fileId: imageRef }, 400)
    const unavailable = createHandler(() => ({
      db, auth: adminAuth, pepper, getBucket: async () => { throw new Error('Test Storage initialization failure') },
    }))
    await call('asset.upload', A, { ...scope, fileId }, 503, png, 'image/png', unavailable)
    assert.equal((await call('session', T, {}, 200, undefined, undefined, unavailable)).role, 'teacher')
    console.log('통과 · 버킷 미설정 및 초기화 실패 시 이미지 API만 제한')
  }

  await Promise.all(opened.slice(2).map(({ project, draft }, index) => {
    draft.brief.impression = `동시 수업 테스트 ${index + 3}`
    return call('projects.save', studentCredentials[index + 2].idToken, { projectId: project.id, draft, expectedRevision: 0 })
  }))

  const draft = createDemoSession().workspace.active
  draft.firstFit.imageId = imageRef
  draft.savedPrediction = { prediction: draft.firstFit.prediction, predictionReason: draft.firstFit.predictionReason }
  draft.recommendationGenerated = true
  draft.recommendedConditions = { ...draft.conditions }
  draft.lab.history = [saveLabSnapshot(draft)]
  draft.studio.works[0].imageId = imageRef
  draft.studio.replacements = { outer: draft.studio.works[0].id }
  draft.studio.replaceReason = '발표용 어깨선을 유지하며 상하 비례를 조정한다.'
  draft.studio.imageId = imageRef
  draft.completedSteps = ['brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'board']
  draft.lastRoute = 'lab'
  const firstWrite = await call('projects.save', A, { ...scope, expectedRevision: 0, draft })
  assert.equal((await call('projects.save', A, { ...scope, expectedRevision: firstWrite.revision, draft })).revision, firstWrite.revision)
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
  assert.equal(roster.students.length, 40)
  assert.equal(roster.projects.length, 40)
  assert.ok(roster.projects.some(p => p.ownerUid === a.project.ownerUid && p.progress === 100))
  const v1 = await call('projects.submit', A2, { ...scope, expectedRevision: firstWrite.revision, draft })
  assert.equal(v1.submissionVersion, 1)
  assert.equal((await call('classes.gallery', T, { classId }))[0].imageId, imageRef)
  if (!withStorage) assert.equal((await db.doc(path).collection('assets').get()).size, 0)
  console.log('통과 · 서버 타임스탬프, 단계별 저장, 저장 충돌, 재로그인, 교사 현황, 보드 첫 제출')

  const feedback = { ...scope, stageId: 'lab', feedbackType: '수정 요청', title: '기장 검토', feedbackText: '재킷의 발표 인상을 설명하세요.', revisionRequested: true, resubmitRequired: true }
  const beforeFeedback = await call('projects.inbox', A, scope)
  assert.equal((await call('projects.inbox', A, { ...scope, inboxVersion: beforeFeedback.inboxVersion })).unchanged, true)
  await call('feedback.write', B, feedback, 403)
  const { feedbackId } = await call('feedback.write', T, feedback)
  await call('feedback.write', T, { ...feedback, feedbackId, title: '기장과 재킷 검토' })
  assert.equal((await call('feedback.history', T, { ...scope, feedbackId }))[0].title, '기장 검토')
  const inbox = await call('projects.inbox', A, { ...scope, inboxVersion: beforeFeedback.inboxVersion })
  assert.equal(inbox.project.status, 'revision_requested')
  assert.equal(inbox.feedback[0].readAt, null)
  await Promise.all([
    rule(path + '/stages/lab', A, 200), rule(path + '/stages/lab', B, 403),
    rule(path + '/submissions/1', A, 200), rule(path + '/submissions/1', secondTeacher.idToken, 403),
    rule(path + '/feedback/' + feedbackId, A, 200), rule(path + '/feedback/' + feedbackId, B, 403),
    rule(path + '/feedback/' + feedbackId + '/edits', A, 403), rule(path + '/feedback/' + feedbackId + '/edits', T, 200),
  ])
  await call('feedback.read', B, { ...scope, feedbackId }, 403)
  await call('feedback.read', A, { ...scope, feedbackId })
  await call('feedback.respond', A, { ...scope, feedbackId, insight: '발표 인상과 밑단을 구분했다.', adoption: '반영', reason: '요구 조건을 명료하게 설명한다.', imageId: imageRef })
  const afterFeedback = await call('projects.inbox', A2, scope)
  assert.ok(afterFeedback.feedback[0].readAt)
  assert.equal(afterFeedback.feedback[0].response.imageId, imageRef)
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
  await call('session', A, {}, [401, 403])
  await call('login', null, { code: recordA.studentCode, pin: recordA.pin }, 401)
  const renewed = await signIn({ ...recordA, pin })
  await call('students.manage', T, { uid: a.project.ownerUid, operation: 'disable' })
  await call('session', renewed, {}, 401)
  await rule(path, renewed, 403)
  assert.equal((await adminAuth.getUser(issued[0].uid)).disabled, true)
  await call('students.manage', T, { uid: a.project.ownerUid, operation: 'enable' })
  assert.equal((await adminAuth.getUser(issued[0].uid)).disabled, false)
  await call('session', renewed, {}, [401, 403])
  assert.equal((await call('session', await signIn({ ...recordA, pin }))).uid, issued[0].uid)
  await call('students.manage', T, { uid: a.project.ownerUid, operation: 'disable' })
  await adminAuth.updateUser(issued[1].uid, { disabled: true })
  assert.deepEqual(await call('login', null, { code: recordB.studentCode, pin: recordB.pin }, 401), loginFailure)
  await adminAuth.deleteUser(issued[1].uid)
  assert.deepEqual(await call('login', null, { code: recordB.studentCode, pin: recordB.pin }, 401), loginFailure)
  await assert.rejects(adminAuth.getUser(issued[1].uid), { code: 'auth/user-not-found' })
  for (let attempt = 0; attempt < 7; attempt++) await call('login', null, { code: `FIT-${runId}-404`, pin: '000000000000' }, 401)
  await call('login', null, { code: `FIT-${runId}-404`, pin: '000000000000' }, 429)
  console.log('통과 · PIN 재발급 후 이전 세션 차단, LMS·Auth 비활성 및 삭제된 UID 로그인 거부, 로그인 시도 제한')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  packaged?.close()
  await Promise.all(getApps().map(async instance => {
    await getFirestore(instance).terminate()
    await deleteApp(instance)
  }))
}
