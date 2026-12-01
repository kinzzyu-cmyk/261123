import { accessProject, assignedClass } from './accounts.mjs'
import { imageId, denied, feedbackTypes, id, invalid, stages, text } from './model.mjs'
import { assertStudent, profileRef, serverTime } from './projects.mjs'
import { isLocalImage } from '../../src/lms/imageRefs.js'
import { FieldValue } from 'firebase-admin/firestore'

export async function writeFeedback(db, actor, data) {
  if (actor.role !== 'teacher') denied()
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const feedback = data.feedbackId ? ref.collection('feedback').doc(id(data.feedbackId)) : ref.collection('feedback').doc()
  const stageId = data.stageId
  const feedbackType = data.feedbackType
  if (!stages.includes(stageId) || !feedbackTypes.includes(feedbackType)) invalid('피드백 단계 또는 유형을 선택하세요.')
  const value = {
    stageId, feedbackType, teacherUid: actor.uid, title: text(data.title, 120, true),
    feedbackText: text(data.feedbackText, 3000, true), revisionRequested: data.revisionRequested === true,
    resubmitRequired: data.resubmitRequired === true, readAt: null, updatedAt: serverTime(),
  }
  return db.runTransaction(async tx => {
    const [root, old] = await tx.getAll(ref, feedback)
    if (root.data()?.classId !== project.classId || (data.feedbackId && (!old.exists || old.data().teacherUid !== actor.uid))) denied()
    if (old.exists) tx.create(feedback.collection('edits').doc(), { ...old.data(), supersededAt: serverTime() })
    tx.set(feedback, { ...value, createdAt: old.data()?.createdAt ?? serverTime() })
    tx.update(ref, {
      lastFeedbackAt: serverTime(),
      inboxVersion: FieldValue.increment(1),
      ...(value.revisionRequested || value.resubmitRequired ? { status: 'revision_requested', revision: root.data().revision + 1 } : {}),
      updatedAt: serverTime(),
    })
    return { feedbackId: feedback.id }
  })
}

export async function feedbackHistory(db, actor, data) {
  if (actor.role !== 'teacher') denied()
  const { ref } = await accessProject(db, actor, data.projectId)
  const feedback = ref.collection('feedback').doc(id(data.feedbackId))
  if (!(await feedback.get()).exists) denied()
  const entries = await feedback.collection('edits').orderBy('supersededAt', 'desc').get()
  return entries.docs.map(doc => ({ ...doc.data(), id: doc.id }))
}

export async function respondFeedback(db, actor, data, response = false) {
  if (actor.role !== 'student') denied()
  const { ref } = await accessProject(db, actor, data.projectId)
  const feedback = ref.collection('feedback').doc(id(data.feedbackId))
  await db.runTransaction(async tx => {
    const [record, student] = await tx.getAll(feedback, profileRef(db, actor.uid))
    assertStudent(student.data(), actor)
    if (!record.exists) denied()
    if (response) {
      if (!['반영', '일부 반영', '미반영'].includes(data.adoption)) invalid('피드백 반영 여부를 선택하세요.')
      const output = {
        insight: text(data.insight, 1200, true), adoption: data.adoption, change: text(data.change ?? '', 1200),
        reason: text(data.reason, 1200, true), imageId: imageId(data.imageId ?? ''), updatedAt: serverTime(),
      }
      if (output.imageId && !isLocalImage(output.imageId)) {
        const asset = ref.collection('assets').doc(output.imageId)
        if ((await tx.get(asset)).data()?.state !== 'ready') invalid('서버에 저장된 작품 이미지를 사용하세요.')
        tx.update(asset, { retained: true })
      }
      tx.set(ref.collection('responses').doc(feedback.id), output)
    }
    if (!record.data().readAt) tx.update(feedback, { readAt: serverTime() })
    if (response || !record.data().readAt) tx.update(ref, { inboxVersion: FieldValue.increment(1) })
  })
  return { ok: true }
}

export const defaultRubric = [
  ['의뢰 조건 해석', 4], ['데이터 기반 비교 탐구', 4],
  ['전공 표현 및 디자인 재설계', 4], ['비판적 활용 및 성찰', 4],
].map(([label, points]) => ({ label, points }))

export async function saveRubric(db, actor, data) {
  const group = await assignedClass(db, actor, data.classId)
  if (!Array.isArray(data.rubric) || data.rubric.length !== 4) invalid('평가 영역은 네 가지를 입력하세요.')
  const rubric = data.rubric.map(item => {
    if (!Number.isInteger(item.points) || item.points < 1 || item.points > 100) invalid('배점은 1–100 사이 정수로 입력하세요.')
    return { label: text(item.label, 80, true), points: item.points }
  })
  await db.collection('todaysFitClasses').doc(group.id).update({ rubric, updatedAt: serverTime() })
  return rubric
}

export async function writeAssessment(db, actor, data) {
  if (actor.role !== 'teacher') denied()
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const group = await assignedClass(db, actor, project.classId)
  const rubric = group.rubric ?? defaultRubric
  if (!Array.isArray(data.levels) || data.levels.length !== 4) invalid('네 영역의 수준과 근거를 입력하세요.')
  const entries = data.levels.map((item, i) => {
    if (![1, 2, 3, 4].includes(item.level)) invalid('평가 수준은 1–4 중 하나여야 합니다.')
    return { ...rubric[i], level: item.level, rationale: text(item.rationale, 1600, true) }
  })
  const finalFeedback = text(data.finalFeedback ?? '', 3000)
  const published = data.publish === true
  await db.runTransaction(async tx => {
    const root = (await tx.get(ref)).data()
    if (!root.submissionVersion || !['submitted', 'resubmitted', 'completed'].includes(root.status)) invalid('제출된 버전을 먼저 확인하세요.')
    const snapshot = { entries, finalFeedback, teacherUid: actor.uid, published, submissionVersion: root.submissionVersion, updatedAt: serverTime() }
    tx.set(ref.collection('assessments').doc('draft'), snapshot)
    if (published) {
      tx.set(ref.collection('assessments').doc('current'), { ...snapshot, publishedAt: serverTime() })
      tx.update(ref, { status: 'completed', revision: root.revision + 1, updatedAt: serverTime(), inboxVersion: FieldValue.increment(1) })
    }
  })
  return { published }
}
