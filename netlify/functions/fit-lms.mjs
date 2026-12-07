import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { assignedClass, checkStudentCodes, classesFor, createClass, identify, loginStudent, manageStudent, registerStudents } from '../lms/accounts.mjs'
import { defaultRubric, feedbackHistory, readAssessmentVersion, respondFeedback, saveRubric, writeAssessment, writeFeedback } from '../lms/feedback.mjs'
import { classExport } from '../lms/exports.mjs'
import { classGallery, classRecords, listProjects, openProject, projectDetail, projectInbox, projectVersion, saveProject } from '../lms/projects.mjs'
import { downloadAsset, removeAsset, uploadAsset, optionalBucket } from '../lms/assets.mjs'
import { HttpError, denied } from '../lms/model.mjs'

let cached
function services() {
  if (cached) return cached
  const { FIT_FIREBASE_PROJECT_ID: projectId, FIT_FIREBASE_STORAGE_BUCKET: storageBucket,
    FIT_FIREBASE_SERVICE_ACCOUNT_JSON: serviceAccount, FIT_PIN_PEPPER: pepper } = process.env
  if (!projectId || !pepper || pepper.length < 32 || !serviceAccount) {
    throw new HttpError(503, '학교 학습 서버가 설정되지 않았습니다. 담당 교사에게 문의하세요.')
  }
  let credentials
  try { credentials = JSON.parse(serviceAccount) }
  catch { throw new HttpError(503, '학교 학습 서버의 Firebase 서비스 계정 JSON 설정을 확인해 주세요.') }
  if (credentials?.project_id !== projectId) throw new HttpError(503, 'Firebase 프로젝트 설정이 일치하지 않습니다.')
  let credential
  try { credential = cert(credentials) }
  catch { throw new HttpError(503, '학교 학습 서버의 Firebase 서비스 계정 키 형식을 확인해 주세요.') }
  const app = initializeApp({ projectId, credential }, 'fit-admin')
  cached = { db: getFirestore(app), auth: getAuth(app), ...optionalBucket(app, storageBucket), pepper }
  return cached
}

const timestampJson = (_key, value) => value?.constructor?.name === 'Timestamp' && typeof value.toDate === 'function' ? value.toDate().toISOString() : value
const json = (body, status = 200, maxBytes = Infinity) => {
  const encoded = JSON.stringify(body, timestampJson)
  if (maxBytes !== Infinity && Buffer.byteLength(encoded) > maxBytes) {
    throw new HttpError(413, '내보낼 기록이 많습니다. 대상 학생을 줄여 다시 시도해 주세요.')
  }
  return new Response(encoded, {
    status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}
const limit = 900_000
async function readData(request) {
  if (Number(request.headers.get('content-length')) > limit) throw new HttpError(413, '요청이 너무 큽니다.')
  const raw = await request.text()
  if (Buffer.byteLength(raw) > limit) throw new HttpError(413, '요청이 너무 큽니다.')
  try {
    const data = JSON.parse(raw)
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('shape')
    return data
  } catch { throw new HttpError(400, '올바른 요청을 보내 주세요.') }
}

export function createHandler(getServices = services, { preview = false } = {}) {
  return async (request, context) => {
    if (request.method !== 'POST') return json({ error: '지원하지 않는 요청입니다.' }, 405)
    const url = new URL(request.url)
    const origin = request.headers.get('origin')
    if (origin && origin !== url.origin) return json({ error: '이 사이트에서만 요청할 수 있습니다.' }, 403)
    const action = url.searchParams.get('action')
    try {
      const authorization = request.headers.get('authorization')
      if (action !== 'login' && !authorization?.match(/^Bearer \S+$/i)) throw new HttpError(401, '로그인이 필요합니다.')
      if (preview) throw new HttpError(403, '배포 미리보기에서는 학교 학습 서버에 연결할 수 없습니다.')
      const deps = getServices()
      if (action === 'login') return json(await loginStudent(deps, await readData(request), context?.ip))
      const actor = await identify(deps, authorization)
      const db = deps.db
      if (action === 'asset.upload') return json(await uploadAsset(deps, actor, Object.fromEntries(url.searchParams), request))
      const data = await readData(request)
      switch (action) {
        case 'session': return json({ role: actor.role, uid: actor.uid, alias: actor.alias, studentCode: actor.studentCode, cloudImages: Boolean(deps.getBucket) })
        case 'classes.list': return json(await classesFor(db, actor))
        case 'classes.create': return json(await createClass(db, actor, data))
        case 'classes.records': return json(await classRecords(db, actor, data.classId))
        case 'classes.gallery': return json(await classGallery(db, actor, data.classId))
        case 'classes.export': return json(await classExport(db, actor, data), 200, 4_500_000)
        case 'students.check': return json(await checkStudentCodes(deps, actor, data))
        case 'students.register': return json(await registerStudents(deps, actor, data))
        case 'students.manage': return json(await manageStudent(deps, actor, data))
        case 'projects.open': return json(await openProject(db, actor, data))
        case 'projects.detail': return json(await projectDetail(db, actor, data.projectId))
        case 'projects.inbox': return json(await projectInbox(db, actor, data.projectId, data.inboxVersion, data.submissionVersion))
        case 'projects.list': return json(await listProjects(db, actor))
        case 'projects.save': return json(await saveProject(db, actor, data))
        case 'projects.submit': return json(await saveProject(db, actor, data, true))
        case 'projects.version': return json(await projectVersion(db, actor, data))
        case 'feedback.write': return json(await writeFeedback(db, actor, data))
        case 'feedback.history': return json(await feedbackHistory(db, actor, data))
        case 'feedback.read': return json(await respondFeedback(db, actor, data))
        case 'feedback.respond': return json(await respondFeedback(db, actor, data, true))
        case 'rubric.get': {
          if (actor.role !== 'teacher') denied()
          const group = await assignedClass(db, actor, data.classId)
          return json(group.rubric ?? defaultRubric)
        }
        case 'rubric.save': return json(await saveRubric(db, actor, data))
        case 'assessments.get': return json(await readAssessmentVersion(db, actor, data))
        case 'assessments.write': return json(await writeAssessment(db, actor, data))
        case 'asset.get': return await downloadAsset(deps, actor, data)
        case 'asset.remove': return json(await removeAsset(deps, actor, data))
        default: return json({ error: '지원하지 않는 요청입니다.' }, 404)
      }
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status)
      // PIN, ID 토큰, 학생 입력 및 서비스 키는 로그에 남기지 않습니다.
      console.error('fit-lms request failed', error.code ?? error.name)
      return json({ error: '서버 요청에 실패했습니다. 연결과 Firebase 설정을 확인하세요.' }, 503)
    }
  }
}

export default createHandler(services, {
  preview: typeof __DEPLOY_PREVIEW__ !== 'undefined' && __DEPLOY_PREVIEW__,
})
