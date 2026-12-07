import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cert, deleteApp, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { deleteApp as deleteClientApp, initializeApp as initializeClientApp } from 'firebase/app'
import { connectFirestoreEmulator, doc, getDoc, getFirestore as getClientFirestore } from 'firebase/firestore'
import localHandler, { createHandler } from '../netlify/functions/fit-lms.mjs'
import { createDemoSession } from '../src/demo.js'
import { saveLabSnapshot } from '../src/fitLab.js'
import { parseStudentCsv } from '../src/lms/views.js'
import { assessmentMetrics, csvText, exportDefinition, exportTypes, fetchClassExport, rowsForExport } from '../src/lms/csvExport.js'
import { feedbackStatus } from '../src/lms/feedbackStatus.js'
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
const classSize = 50
const artifactDir = process.env.FIT_QA_ARTIFACTS
const requestedStudents = parseStudentCsv(['studentCode,displayName,grade,number', ...Array.from({ length: classSize }, (_, index) => {
  const suffix = index.toString(36).padStart(2, '0').toUpperCase()
  return `FIT-${runId}${suffix},가상 학생 ${index + 1},2,${String(index + 1).padStart(3, '0')}`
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
  assert.ok([status].flat().includes(res.status), `${action}: HTTP ${res.status}, expected ${status}`)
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
  const setup = await call('classes.create', T, { name: '루브릭 준비용 학급 · 테스트', prefix: runId + 'R' })
  const initialRubric = [
    '의뢰 조건 해석', '데이터 기반 비교 탐구', '전공 표현 및 디자인 재설계', '비판적 활용 및 성찰',
  ].map(label => ({ label, points: 4 }))
  const setupScope = { classId: setup.id }
  assert.deepEqual((await call('classes.records', T, setupScope)).students, [])
  assert.deepEqual(await call('rubric.get', T, setupScope), initialRubric)
  const configuredRubric = initialRubric.map((entry, index) => ({ ...entry, points: index + 3 }))
  assert.deepEqual(await call('rubric.save', T, { ...setupScope, rubric: configuredRubric }), configuredRubric)
  const setupStudents = Array.from({ length: 40 }, (_, index) => ({
    code: `FIT-R${runId}${String(index + 1).padStart(2, '0')}`, alias: `루브릭 가상 학생 ${index + 1}`, grade: '2',
  }))
  assert.equal((await call('students.register', T, { ...setupScope, students: setupStudents })).results.length, 40)
  const setupRecords = await call('classes.records', T, setupScope)
  assert.equal(setupRecords.students.length, 40)
  assert.deepEqual(setupRecords.projects, [])
  assert.ok(setupRecords.students.every(student => !student.activeProjectId))
  const updatedRubric = configuredRubric.map(entry => ({ ...entry, label: entry.label + ' (수업)' }))
  await call('rubric.save', T, { ...setupScope, rubric: updatedRubric })
  const reauthenticatedTeacher = await google('teacher')
  assert.equal(reauthenticatedTeacher.localId, teacher.localId)
  assert.deepEqual(await call('rubric.get', reauthenticatedTeacher.idToken, setupScope), updatedRubric)
  assert.deepEqual(await call('rubric.get', reauthenticatedTeacher.idToken, { classId }), initialRubric)
  await call('rubric.get', secondTeacher.idToken, setupScope, 403)
  await call('rubric.save', secondTeacher.idToken, { ...setupScope, rubric: initialRubric }, 403)
  assert.deepEqual(await call('rubric.get', T, setupScope), updatedRubric)
  console.log('통과 · 학생 0명·미시작 40명 학급의 루브릭 설정, 기본 16점, 학급별 저장·재로그인 및 담당 외 차단')
  const checked = await call('students.check', T, { classId, students: requestedStudents })
  assert.equal(checked.results.length, classSize)
  assert.ok(checked.results.every(record => record.available))
  const { results } = await call('students.register', T, { classId, students: requestedStudents })
  assert.equal(results.length, classSize)
  assert.equal(new Set(results.map(record => record.pin)).size, classSize)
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
  await call('rubric.get', A, { classId }, 403)
  await call('rubric.save', A, { classId, rubric: initialRubric }, 403)
  await call('assessments.write', T, { ...scope, submissionVersion: 0, publish: true }, 400)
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
  console.log('통과 · Google 에뮬레이터 교사 승인·학급 범위, 학생 50명 PIN/Custom Token, Firebase Rules 및 서버 교차 접근 차단')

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
  draft.brief.problem = '작품·포트폴리오 운반 · 장시간 걷기'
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
  assert.equal(roster.students.length, classSize)
  assert.equal(roster.projects.length, classSize)
  assert.ok(roster.projects.some(p => p.ownerUid === a.project.ownerUid && p.progress === 100))
  const v1 = await call('projects.submit', A2, { ...scope, expectedRevision: firstWrite.revision, draft })
  assert.equal(v1.submissionVersion, 1)
  await call('projects.save', A2, { ...scope, expectedRevision: v1.revision, draft }, 409)
  await rule(path + '/submissions/1', B, 403)
  const rubric = await call('rubric.get', T, { classId })
  const assessment = {
    ...scope, levels: [4, 4, 4, 3].map(level => ({ level, rationale: '관찰과 해석이 근거에 연결된다.' })),
    finalFeedback: '작품 운반 동작을 시험하세요.',
  }
  await call('assessments.write', T, assessment)
  assert.equal((await call('projects.inbox', A, scope)).assessment, null)
  await rule(path + '/assessments/draft', A, 403)
  await rule(path + '/assessments/draft', T, 200)
  await call('assessments.write', T, { ...assessment, submissionVersion: 1, publish: true })
  const firstAssessment = (await call('projects.detail', A, scope)).assessment
  const firstScope = { ...scope, submissionVersion: 1 }
  assert.deepEqual((await call('assessments.get', T, firstScope)).assessment, firstAssessment)
  await call('assessments.get', A, firstScope, 403)
  await call('assessments.get', secondTeacher.idToken, firstScope, 403)
  assert.deepEqual(assessmentMetrics(firstAssessment), { total: 15, maximum: 16, percentage: 93.75 })
  assert.deepEqual(firstAssessment.entries.map(({ label, points }) => ({ label, points })), rubric)
  const completed = (await call('projects.inbox', A, scope)).project
  await call('projects.save', A, { ...scope, expectedRevision: completed.revision, draft }, 409)
  await rule(path, A, 403, 'PATCH')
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
  const { feedbackId: noResponseId } = await call('feedback.write', T, { ...feedback, title: '반영 기록과 별개인 수정 요청' })
  await call('feedback.read', A, { ...scope, feedbackId: noResponseId })
  const afterFeedback = await call('projects.inbox', A2, scope)
  const responseRecord = afterFeedback.feedback.find(item => item.id === feedbackId)
  assert.ok(responseRecord.readAt)
  assert.equal(responseRecord.response.imageId, imageRef)
  assert.equal(responseRecord.feedbackText, feedback.feedbackText)
  assert.equal(feedbackStatus(afterFeedback.feedback.find(item => item.id === noResponseId)).resubmission, '재제출 필요')
  assert.deepEqual((await call('projects.inbox', B, { projectId: b.project.id })).feedback, [])
  draft.studio.replaceReason = '수정 · 발표에서 단정한 어깨선을 강조하고 이동 시 재킷 밑단을 확인한다.'
  const revised = await call('projects.save', A2, { ...scope, expectedRevision: afterFeedback.project.revision, draft })
  const v2 = await call('projects.submit', A2, { ...scope, expectedRevision: revised.revision, draft })
  assert.equal(v2.status, 'resubmitted')
  assert.equal(v2.submissionVersion, 2)
  const resubmitted = await call('projects.inbox', A2, { ...scope, inboxVersion: afterFeedback.inboxVersion, submissionVersion: 1 })
  assert.equal(resubmitted.unchanged, undefined)
  assert.equal(resubmitted.inboxVersion, afterFeedback.inboxVersion)
  assert.equal((await call('projects.inbox', A2, { ...scope, inboxVersion: resubmitted.inboxVersion, submissionVersion: 2 })).unchanged, true)
  const waiting = resubmitted.feedback.find(item => item.id === noResponseId)
  assert.equal(waiting.submissionVersion, 1)
  assert.equal(waiting.resubmittedVersion, 2)
  assert.equal(waiting.response, null)
  assert.equal(feedbackStatus(waiting).assessment, '미평가')
  const versions = await Promise.all(['1', '2'].map(version => call('projects.version', T, { ...scope, version })))
  assert.notEqual(versions[0].draft.studio.replaceReason, versions[1].draft.studio.replaceReason)
  const latest = async () => (await call('classes.export', T, { classId, type: 'summary', studentUids: [issued[0].uid] })).records[0]
  assert.equal((await latest()).assessment, null)
  assert.equal((await latest()).assessmentStatus, '최신 제출 미평가')
  const changedRubric = rubric.map(({ label }) => ({ label: label + ' (변경)', points: 5 }))
  await call('rubric.save', T, { classId, rubric: changedRubric })
  assert.deepEqual((await call('assessments.get', T, firstScope)).assessment, firstAssessment)
  await call('assessments.write', T, { ...assessment, submissionVersion: 1, publish: true }, 409)
  await call('assessments.write', T, { ...assessment, submissionVersion: 2, expectedRubric: rubric }, 409)
  await call('assessments.write', T, { ...assessment, submissionVersion: 2, expectedRubric: changedRubric })
  assert.equal((await call('projects.inbox', A, scope)).assessment.submissionVersion, 1)
  assert.equal((await latest()).assessmentStatus, '평가 초안')
  await call('assessments.write', T, { ...assessment, submissionVersion: 2, publish: true })
  const finalized = await call('projects.inbox', A, scope)
  assert.equal(finalized.assessment.submissionVersion, 2)
  assert.equal(finalized.project.status, 'completed')
  assert.deepEqual((await call('assessments.get', T, firstScope)).assessment, firstAssessment)
  const secondScope = { ...scope, submissionVersion: 2 }
  assert.deepEqual((await call('assessments.get', T, secondScope)).assessment, finalized.assessment)
  await call('rubric.save', T, { classId, rubric })
  await call('assessments.write', T, { ...assessment, ...secondScope, expectedRubric: changedRubric, finalFeedback: '공개 전용 확인 초안' })
  const savedDraft = (await call('assessments.get', T, secondScope)).assessment
  assert.equal(savedDraft.published, false)
  assert.deepEqual(savedDraft.entries.map(({ label, points }) => ({ label, points })), changedRubric)
  assert.deepEqual((await call('projects.inbox', A, scope)).assessment, finalized.assessment)
  assert.deepEqual((await call('assessments.get', T, firstScope)).assessment, firstAssessment)
  await call('rubric.save', T, { classId, rubric: changedRubric })
  assert.deepEqual(feedbackStatus(finalized.feedback.find(item => item.id === noResponseId)), {
    read: '읽음', response: '반영 기록 미작성', resubmission: '재제출 완료', resubmittedVersion: 2, assessment: '평가 완료',
  })
  assert.equal((await db.doc(path + '/responses/' + noResponseId).get()).exists, false)
  const afterSignIn = await signIn(recordA)
  const reopened = await call('projects.open', afterSignIn)
  assert.equal(reopened.project.id, project)
  assert.equal(reopened.project.status, 'completed')
  assert.equal(reopened.project.submissionVersion, 2)
  assert.deepEqual(assessmentMetrics(reopened.assessment), { total: 15, maximum: 20, percentage: 75 })
  const blockedDraft = { ...draft, brief: { ...draft.brief, impression: '평가 후 수정 차단 검증' } }
  for (const action of ['projects.save', 'projects.submit'])
    await call(action, afterSignIn, { ...scope, expectedRevision: reopened.project.revision, draft: blockedDraft }, 409)
  assert.deepEqual(await call('projects.version', afterSignIn, { ...scope, version: '2' }), versions[1])
  assert.deepEqual((await db.doc(path + '/assessmentResults/1').get()).data().entries, firstAssessment.entries)
  assert.deepEqual((await latest()).assessment.entries.map(({ label, points }) => ({ label, points })), changedRubric)
  await rule(path + '/assessments/current', A, 200)
  await rule(path + '/assessments/current', B, 403)
  await rule(path + '/assessmentResults/2', A, 200)
  await rule(path + '/assessmentResults/2', B, 403)
  await call('classes.export', A, { classId, type: 'summary' }, 403)
  await call('classes.export', secondTeacher.idToken, { classId, type: 'summary' }, 403)
  console.log('통과 · 피드백 이력·읽음·응답, 미작성 응답과 재제출 구분, 공개 평가 이후 재로그인·수정 차단')

  const otherClass = await call('classes.create', secondTeacher.idToken, { name: '다른 가상 학급', prefix: 'OTHER' })
  await db.collection('todaysFitUsers').doc('qa-outside-' + runId).set({
    classId: otherClass.id, studentCode: 'FIT-OUTSIDE', alias: '외부 학급 표식',
  })
  await call('classes.records', T, { classId: otherClass.id }, 403)
  for (const type of exportTypes) {
    await call('classes.export', T, { classId: otherClass.id, type, studentUids: [issued[0].uid] }, 403)
  }
  const testDate = new Date('2026-12-04T15:01:02Z')
  const legacyScore = {
    published: true, entries: firstAssessment.entries.map(({ score, ...entry }) => entry), finalFeedback: firstAssessment.finalFeedback,
    publishedAt: testDate,
  }
  const seedSubmission = async (index, status, version = 1) => {
    const target = opened[index].project
    const ref = db.collection('todaysFitProjects').doc(target.id)
    const batch = db.batch()
    batch.update(ref, { status, submissionVersion: version, submittedAt: testDate, projectTitle: FieldValue.delete() })
    for (let i = 1; i <= version; i++) {
      batch.set(ref.collection('submissions').doc(String(i)), { version: i, ownerUid: target.ownerUid, submittedAt: testDate, draft })
    }
    await batch.commit()
    return ref
  }
  await seedSubmission(2, 'submitted')
  await seedSubmission(3, 'revision_requested')
  await seedSubmission(4, 'resubmitted', 2)
  const draftRef = await seedSubmission(5, 'submitted')
  await call('assessments.write', T, { ...assessment, projectId: draftRef.id, finalFeedback: 'PRIVATE-DRAFT-MARKER' })
  const oldRef = await seedSubmission(6, 'completed')
  await oldRef.collection('assessments').doc('current').set({ ...legacyScore, submissionVersion: 1 })
  const legacyFeedback = await oldRef.collection('feedback').add({
    stageId: 'review', feedbackType: '최종 종합 피드백', title: '이전 피드백', teacherUid: teacher.localId,
    feedbackText: '쉼표, "인용"\n둘째 줄', createdAt: testDate,
  })
  await call('feedback.write', T, {
    projectId: oldRef.id, feedbackId: legacyFeedback.id, stageId: 'review', feedbackType: '최종 종합 피드백',
    title: '이전 피드백', feedbackText: '쉼표, "인용"\n둘째 줄',
  })
  const oldDetail = await call('projects.detail', studentCredentials[6].idToken, { projectId: oldRef.id })
  assert.equal(oldDetail.project.projectTitle, '')
  assert.equal(oldDetail.feedback[0].submissionVersion, undefined)
  assert.equal((await oldRef.collection('assessmentResults').get()).size, 0)
  assert.deepEqual(assessmentMetrics(oldDetail.assessment), { total: 15, maximum: 16, percentage: 93.75 })
  const unknownRef = await seedSubmission(7, 'completed')
  await unknownRef.collection('assessments').doc('current').set(legacyScore)
  const unknownDetail = await call('projects.detail', studentCredentials[7].idToken, { projectId: unknownRef.id })
  assert.equal(unknownDetail.assessment.submissionVersion, undefined)
  const zeroRef = await seedSubmission(8, 'submitted')
  await call('assessments.write', T, {
    ...assessment, projectId: zeroRef.id, publish: true, levels: assessment.levels.map(item => ({ ...item, level: 0 })),
  })
  await call('students.manage', T, { uid: issued[9].uid, operation: 'disable' })
  await call('projects.detail', studentCredentials[9].idToken, { projectId: opened[9].project.id }, [401, 403])
  await rule('todaysFitProjects/' + opened[9].project.id, studentCredentials[9].idToken, 403)
  const textFixture = '=1+2, "인용"\n둘째 줄'
  opened[10].draft.brief.impression = textFixture
  await call('projects.save', studentCredentials[10].idToken, {
    projectId: opened[10].project.id, expectedRevision: 1, draft: opened[10].draft,
  })
  const extra = await call('projects.open', studentCredentials[11].idToken, { newProject: true })
  const recordsStart = performance.now()
  const classRecords = await call('classes.records', T, { classId })
  const timings = { 'classes.records': { ms: Math.round(performance.now() - recordsStart), bytes: Buffer.byteLength(JSON.stringify(classRecords)) } }
  assert.equal(classRecords.students.length, classSize)
  assert.equal(classRecords.projects.length, classSize + 1)
  assert.ok(classRecords.projects.some(item => item.id === extra.project.id))
  const exported = {}
  const files = new Map()
  const exportScope = { classId, studentUids: [...issued.slice(0, 49).map(item => item.uid), 'qa-outside-' + runId] }
  assert.equal((await call('classes.export', T, { ...exportScope, type: 'roster' })).records.length, 49)
  const keyFor = {
    roster: r => r.studentCode, progress: r => r.projectId, summary: r => r.studentCode,
    assessment: r => JSON.stringify([r.projectId, r.submissionVersion]),
    feedback: r => JSON.stringify([r.projectId, r.feedbackId]),
    learning: r => JSON.stringify([r.projectId, r.submissionVersion, r.stageName, r.item]),
  }
  for (const type of exportTypes) {
    const start = performance.now()
    const payload = await call('classes.export', T, { classId, type, studentUids: issued.map(item => item.uid) })
    const apiMs = Math.round(performance.now() - start)
    const keys = payload.records.map(keyFor[type])
    assert.equal(new Set(keys).size, keys.length, type + ' unique rows')
    assert.ok(payload.records.every(item => results.some(student => student.studentCode === item.studentCode)))
    const raw = JSON.stringify(payload)
    assert.doesNotMatch(raw, /"pin"|"password"|"token"|"teacherUid"|"imageId":\s*"data:/i)
    for (const student of results) assert.ok(!raw.includes(student.pin))
    const { prefix, columns } = exportDefinition(type)
    const rows = rowsForExport(type, payload)
    const csv = csvText(columns, rows)
    assert.ok(Buffer.from(csv).subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])))
    assert.ok(rows.every(row => row.length === columns.length))
    exported[type] = payload.records
    files.set(prefix + '.csv', csv)
    timings[type] = { ms: apiMs, bytes: Buffer.byteLength(raw), records: keys.length, csvRows: rows.length }
  }
  assert.equal(exported.roster.length, classSize)
  assert.equal(exported.progress.length, classSize + 1)
  assert.equal(exported.summary.length, classSize)
  assert.ok(['미시작', '진행 중', '제출 완료', '수정 요청', '재제출 완료', '평가 완료'].every(status =>
    exported.progress.some(row => row.statusName === status)))
  assert.equal(exported.summary.filter(row => row.active === false).length, 1)
  assert.ok(exported.summary.some(row => row.assessmentStatus === '평가 초안'))
  assert.equal(exported.summary.find(row => row.projectId === unknownRef.id).assessment, null)
  assert.equal(exported.assessment.filter(row => row.assessment).length, 5)
  assert.equal(exported.assessment.filter(row => row.projectId === project && row.assessment).length, 2)
  assert.equal(exported.assessment.find(row => row.projectId === unknownRef.id && row.assessment).submissionVersion, '')
  assert.equal(exported.assessment.find(row => row.projectId === draftRef.id).assessment, null)
  assert.equal(exported.assessment.find(row => row.projectId === zeroRef.id).assessment.totalScore, 0)
  assert.equal(exported.feedback.length, 3)
  assert.equal(exported.feedback.find(row => row.feedbackId === feedbackId).response.adoption, '반영')
  const unresolvedResponse = exported.feedback.find(row => row.feedbackId === noResponseId)
  assert.equal(unresolvedResponse.response, null)
  assert.deepEqual(feedbackStatus(unresolvedResponse), feedbackStatus(finalized.feedback.find(item => item.id === noResponseId)))
  assert.equal(exported.feedback.find(row => row.feedbackId === legacyFeedback.id).submissionVersion, '')
  assert.ok(exported.learning.some(row => row.projectId === project && row.submissionVersion === 1))
  assert.ok(exported.learning.some(row => row.projectId === project && row.submissionVersion === 2))
  assert.ok(exported.learning.some(row => row.content === textFixture))
  assert.ok(files.get('fit-learning-records.csv').includes(csvText([], [[textFixture]]).slice(3)))
  const learningRows = rowsForExport('learning', { records: exported.learning })
  assert.ok(learningRows.some(row => row[6] === '의뢰인이 원하는 인상' && row[7] === 'impression' && row[8] === textFixture))
  assert.ok(learningRows.some(row => row[7] === 'problem' && row[8] === '작품·포트폴리오 운반 · 장시간 걷기'))
  assert.ok(learningRows.some(row => row[7] === 'conditions.purpose' && row[8] === draft.conditions.purpose))
  assert.ok(learningRows.some(row => row[6] === '보드 저장 완료 여부' && row[7] === 'completed' && row[8] === true))
  assert.ok(learningRows.some(row => row[6] === '실험 1 · 조건 B · 걷는 시간(분)' && row[7] === 'history[0].b.walkMinutes'))
  assert.ok(files.get('fit-feedback.csv').includes('"쉼표, ""인용""\n둘째 줄"'))
  assert.ok(files.get('fit-students.csv').includes('"\u200c001"'))
  assert.ok(files.get('fit-assessment.csv').includes('"15","16","93.75"'))
  assert.ok(files.get('fit-assessment.csv').includes('"0","20","0"'))
  assert.ok(!files.get('fit-assessment.csv').includes('PRIVATE-DRAFT-MARKER'))
  const firstForty = new Set(results.slice(0, 40).map(student => student.studentCode))
  for (const type of exportTypes) {
    const subset = await call('classes.export', T, { classId, type, studentUids: issued.slice(0, 40).map(item => item.uid) })
    const expected = exported[type].filter(row => firstForty.has(row.studentCode)).map(keyFor[type]).sort()
    assert.deepEqual(subset.records.map(keyFor[type]).sort(), expected, type + ' exact 40-student scope')
  }
  console.log('통과 · 가상 학생 40명 별도 범위의 6종 내보내기, 누락 및 중복 검사')
  const oldRoot = await oldRef.get()
  await oldRef.update({ status: 'resubmitted', submissionVersion: 2 })
  await call('assessments.write', T, { ...assessment, projectId: oldRef.id, publish: true })
  assert.equal((await oldRef.collection('assessmentResults').doc('1').get()).data().submissionVersion, 1)
  assert.deepEqual((await oldRef.collection('assessmentResults').doc('1').get()).data().entries, legacyScore.entries)
  assert.equal(oldRoot.data().submissionVersion, 1)
  if (artifactDir) {
    await mkdir(artifactDir, { recursive: true })
    for (const [name, csv] of files) await writeFile(join(artifactDir, name), csv)
    await writeFile(join(artifactDir, 'emulator-measurements.json'), JSON.stringify(timings, null, 2))
    await writeFile(join(artifactDir, 'assessment-fixture.json'), JSON.stringify(oldDetail.assessment))
  }
  console.log('통과 · 50명, 51개 프로젝트, CSV 6종, 기존 평가와 피드백, 권한 및 버전 연결', timings)

  await Promise.all(Array.from({ length: 24 }, (_, index) => seedSubmission(index + 20, 'resubmitted', 2)))
  const stressScope = { classId, type: 'learning', studentUids: issued.map(item => item.uid) }
  const stressStart = performance.now()
  let splits = 0
  const stress = await fetchClassExport(async (action, data) => {
    const response = await call(action, T, data, [200, 413])
    if (response.error) {
      assert.match(response.error, /내보낼 기록이 많습니다/)
      splits++
      throw Object.assign(new Error(response.error), { status: 413 })
    }
    return response
  }, stressScope)
  assert.ok(splits > 0)
  assert.equal(new Set(stress.records.map(keyFor.learning)).size, stress.records.length)
  for (let index = 20; index < 44; index++) {
    const required = stress.records.filter(item => item.projectId === opened[index].project.id)
    assert.deepEqual(new Set(required.map(item => item.submissionVersion)), new Set([1, 2]))
  }
  timings.learningStress = {
    ms: Math.round(performance.now() - stressStart), bytes: Buffer.byteLength(JSON.stringify(stress)), records: stress.records.length, splits,
  }
  const stressCsv = csvText(exportDefinition('learning').columns, rowsForExport('learning', stress))
  assert.ok(stressCsv.includes('수정 · 발표에서 단정한 어깨선을 강조하고'))
  if (artifactDir) {
    await writeFile(join(artifactDir, 'fit-learning-records-stress.csv'), stressCsv)
    await writeFile(join(artifactDir, 'emulator-measurements.json'), JSON.stringify(timings, null, 2))
  }
  console.log('통과 · 대용량 내보내기 분할 재요청', timings.learningStress)

  const freshProject = await call('projects.open', afterSignIn, { newProject: true })
  assert.notEqual(freshProject.project.id, project)
  assert.equal(freshProject.project.status, 'not_started')
  assert.equal(freshProject.project.submissionVersion, 0)
  assert.equal(freshProject.assessment, null)
  await call('projects.open', afterSignIn, scope)
  const retained = await call('projects.detail', afterSignIn, scope)
  assert.equal(retained.project.status, 'completed')
  assert.equal(retained.assessment.submissionVersion, 2)
  assert.deepEqual(await call('projects.version', afterSignIn, { ...scope, version: '1' }), versions[0])
  assert.deepEqual(await call('projects.version', afterSignIn, { ...scope, version: '2' }), versions[1])
  const newest = await latest()
  assert.equal(newest.projectId, freshProject.project.id)
  assert.equal(newest.assessment, null)
  console.log('통과 · 새 프로젝트 시작과 이전 제출·평가 보존, 최근 저장 프로젝트의 학급 통합 결과')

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
