import { FieldValue } from 'firebase-admin/firestore'
import { accessProject, assignedClass } from './accounts.mjs'
import { isLocalImage } from '../../src/lms/imageRefs.js'
import { feedbackResolution, needsResubmissionHistory, submissionHeaders } from './feedbackStatus.mjs'
import {
  asDraft, assetIds, cleanDraft, conflict, denied, editable, HttpError, id,
  samePayload, stagePayloads, stages, statusForSave, statusForSubmit,
} from './model.mjs'

export const serverTime = () => FieldValue.serverTimestamp()
const projectCollection = db => db.collection('todaysFitProjects')
export const profileRef = (db, uid) => db.collection('todaysFitUsers').doc(uid)
export const refsForStages = ref => stages.map(stage => ref.collection('stages').doc(stage))
export const stageData = docs => Object.fromEntries(docs.filter(doc => doc.exists).map(doc => [doc.id, doc.data().payload]))
export function rows(snapshot) { return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id })) }
const summary = p => ({
  id: p.id, ownerUid: p.ownerUid, studentCode: p.studentCode, classId: p.classId, currentStage: p.currentStage,
  projectTitle: p.projectTitle ?? '',
  progress: p.progress, status: p.status, revision: p.revision, submissionVersion: p.submissionVersion,
  createdAt: p.createdAt, updatedAt: p.updatedAt, lastAccessAt: p.lastAccessAt, submittedAt: p.submittedAt ?? null,
  startedAt: p.startedAt ?? null, lastFeedbackAt: p.lastFeedbackAt ?? null,
})

export function assertStudent(profile, actor) {
  if (actor.role !== 'student' || profile?.active !== true ||
    profile.authVersion !== actor.authVersion || profile.classId !== actor.classId) denied()
}

async function setActive(db, actor, { newProject = false, projectId = '' } = {}) {
  if (actor.role !== 'student') denied()
  const profileDoc = profileRef(db, actor.uid)
  const freshRef = projectCollection(db).doc()
  return db.runTransaction(async tx => {
    const profile = (await tx.get(profileDoc)).data()
    assertStudent(profile, actor)
    const targetId = projectId || (!newProject && profile.activeProjectId)
    if (targetId) {
      const target = projectCollection(db).doc(id(targetId))
      const project = (await tx.get(target)).data()
      if (project?.ownerUid !== actor.uid || project.classId !== actor.classId) denied()
      if (profile.activeProjectId !== targetId) tx.update(profileDoc, { activeProjectId: targetId })
      tx.update(target, { lastAccessAt: serverTime() })
      return targetId
    }
    tx.create(freshRef, {
      ownerUid: actor.uid, studentCode: profile.studentCode, classId: profile.classId,
      projectTitle: '오늘의 핏, 내가 고쳐 입는 의복', currentStage: 'brief', completedStages: [], progress: 0,
      status: 'not_started', revision: 0, submissionVersion: 0, assetCount: 0,
      createdAt: serverTime(), updatedAt: serverTime(), lastAccessAt: serverTime(),
    })
    tx.update(profileDoc, { activeProjectId: freshRef.id })
    return freshRef.id
  })
}

export async function projectDetail(db, actor, projectId) {
  const { ref, project } = await accessProject(db, actor, projectId)
  const versions = submissionHeaders(ref)
  const [profile, group, docs, submissions, inbox] = await Promise.all([
    profileRef(db, project.ownerUid).get(), db.collection('todaysFitClasses').doc(project.classId).get(),
    db.getAll(...refsForStages(ref)),
    versions, readInbox(ref, actor, project, versions),
  ])
  const student = profile.data()
  if (!student) denied()
  const payloads = stageData(docs)
  return {
    ...inbox, profile: {
      alias: student.alias, studentCode: student.studentCode, classId: student.classId,
      className: group.data()?.name ?? '', grade: student.grade ?? '', number: student.number ?? '',
    },
    draft: asDraft(project, payloads, student), stageData: payloads,
    versions: submissions,
  }
}

async function readInbox(ref, actor, project, knownVersions) {
  const [feedback, responses, evaluation, draftAssessment] = await Promise.all([
    ref.collection('feedback').orderBy('createdAt', 'desc').get(), ref.collection('responses').get(),
    ref.collection('assessments').doc('current').get(),
    actor.role === 'teacher' ? ref.collection('assessments').doc('draft').get() : null,
  ])
  const assessment = evaluation.data()
  const items = rows(feedback)
  const versions = needsResubmissionHistory(project, items) ? await (knownVersions ?? submissionHeaders(ref)) : []
  const studentResponses = new Map(rows(responses).map(item => [item.id, item]))
  return {
    project: summary(project),
    inboxVersion: project.inboxVersion ?? 0,
    feedback: items.map(item => ({ ...item, ...feedbackResolution(item, project, versions, assessment),
      response: studentResponses.get(item.id) ?? null })),
    assessment: actor.role === 'teacher' ? draftAssessment?.data() ?? assessment ?? null : assessment?.published ? assessment : null,
  }
}

export async function projectInbox(db, actor, projectId, inboxVersion, submissionVersion) {
  const { ref, project } = await accessProject(db, actor, projectId)
  if (inboxVersion === (project.inboxVersion ?? 0) && (submissionVersion === undefined || submissionVersion === project.submissionVersion))
    return { project: summary(project), unchanged: true }
  return readInbox(ref, actor, project)
}

export async function projectVersion(db, actor, data) {
  const { ref } = await accessProject(db, actor, data.projectId)
  const snap = await ref.collection('submissions').doc(id(data.version)).get()
  if (!snap.exists) denied()
  return snap.data()
}

export async function openProject(db, actor, data) {
  const projectId = await setActive(db, actor, data)
  return projectDetail(db, actor, projectId)
}

export async function listProjects(db, actor) {
  if (actor.role !== 'student') denied()
  const result = await projectCollection(db).where('ownerUid', '==', actor.uid).get()
  return rows(result).filter(project => project.classId === actor.classId).map(summary)
}

export async function classRecords(db, actor, classId) {
  const group = await assignedClass(db, actor, classId)
  const [students, projects] = await Promise.all([
    db.collection('todaysFitUsers').where('classId', '==', group.id).get(),
    projectCollection(db).where('classId', '==', group.id).get(),
  ])
  return {
    group: { id: group.id, name: group.name },
    students: rows(students).map(p => ({
      uid: p.id, studentCode: p.studentCode, alias: p.alias, grade: p.grade, number: p.number,
      active: p.active, createdAt: p.createdAt, activeProjectId: p.activeProjectId,
    })),
    projects: rows(projects).map(summary),
  }
}

export async function classGallery(db, actor, classId) {
  const group = await assignedClass(db, actor, classId)
  const snapshot = await projectCollection(db).where('classId', '==', group.id)
    .select('studentCode', 'submissionVersion', 'coverImageId', 'submittedAt').get()
  return rows(snapshot).filter(project => project.submissionVersion > 0)
    .sort((a, b) => (b.submittedAt?.toMillis() ?? 0) - (a.submittedAt?.toMillis() ?? 0))
    .map(project => ({ projectId: project.id, studentCode: project.studentCode, imageId: project.coverImageId ?? '' }))
}

export async function saveProject(db, actor, data, submit = false) {
  if (actor.role !== 'student') denied()
  const ref = projectCollection(db).doc(id(data.projectId))
  const studentRef = profileRef(db, actor.uid)
  return db.runTransaction(async tx => {
    const [root, student, ...oldStages] = await tx.getAll(ref, studentRef, ...refsForStages(ref))
    const profile = student.data()
    const project = root.data()
    assertStudent(profile, actor)
    if (project?.ownerUid !== actor.uid || project.classId !== actor.classId) denied()
    if (!editable(project.status)) conflict('제출된 상태에서는 수정할 수 없습니다. 담당 교사에게 문의하세요.')
    if (!Number.isInteger(data.expectedRevision) || data.expectedRevision !== project.revision) conflict()
    const draft = cleanDraft(data.draft, { ...project, id: ref.id }, profile, stageData(oldStages))
    const files = assetIds(draft)
    if (submit && draft.completedSteps.length !== 7) throw new HttpError(400, '필수 학습 단계를 완료한 뒤 제출하세요.')
    const payloads = stagePayloads(draft)
    if (Buffer.byteLength(JSON.stringify(payloads)) > 600_000) throw new HttpError(413, '학습 기록이 너무 큽니다. 실험 기록 및 문장 길이를 확인하세요.')
    const changedStages = oldStages.filter(doc => !samePayload(doc.data(), payloads[doc.id]))
    if (!submit && !changedStages.length && draft.lastRoute === project.currentStage &&
      JSON.stringify(draft.completedSteps) === JSON.stringify(project.completedStages)) {
      return { revision: project.revision, status: project.status, submissionVersion: project.submissionVersion }
    }
    const fileRefs = files.filter(key => !isLocalImage(key)).map(key => ref.collection('assets').doc(key))
    if (fileRefs.length) {
      const images = await tx.getAll(...fileRefs)
      if (images.some(image => image.data()?.state !== 'ready')) throw new HttpError(400, '서버에 저장되지 않은 이미지가 포함되어 있습니다.')
    }
    const revision = project.revision + 1
    const submissionVersion = project.submissionVersion + (submit ? 1 : 0)
    const status = submit ? statusForSubmit(project.status, project.submissionVersion) : statusForSave(project.status)
    for (const old of changedStages) {
      tx.set(old.ref, {
        payload: payloads[old.id], createdAt: old.data()?.createdAt ?? serverTime(), updatedAt: serverTime(),
      })
    }
    let coverImageId = ''
    if (submit) {
      if (submissionVersion > 30) conflict('제출 이력이 30개입니다. 담당 교사에게 문의하세요.')
      tx.create(ref.collection('submissions').doc(String(submissionVersion)), {
        version: submissionVersion, ownerUid: actor.uid, status, draft, submittedAt: serverTime(),
      })
      for (const file of fileRefs) tx.update(file, { retained: true })
      const replacementIds = Object.values(draft.studio.replacements)
      coverImageId = draft.studio.imageId || draft.studio.works.find(work => replacementIds.includes(work.id))?.imageId || files[0] || ''
    }
    tx.update(ref, {
      revision, status, submissionVersion, currentStage: draft.lastRoute, completedStages: draft.completedSteps,
      progress: Math.round(draft.completedSteps.length / 7 * 100), updatedAt: serverTime(), lastAccessAt: serverTime(),
      ...(!project.startedAt ? { startedAt: serverTime() } : {}),
      ...(submit ? { submittedAt: serverTime(), coverImageId } : {}),
    })
    return { revision, status, submissionVersion }
  })
}
