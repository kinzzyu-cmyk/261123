import { accessProject, assignedClass } from './accounts.mjs'
import { conflict, imageId, denied, feedbackTypes, id, invalid, stages, text } from './model.mjs'
import { assertStudent, profileRef, serverTime } from './projects.mjs'
import { isLocalImage } from '../../src/lms/imageRefs.js'
import { FieldValue } from 'firebase-admin/firestore'
import { canAssessSubmission, rubricFromAssessment, sameRubric } from '../../src/lms/assessment.js'
import { matchesPublishedVersion } from './feedbackStatus.mjs'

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
    resubmitRequired: data.resubmitRequired === true,
    readAt: null, updatedAt: serverTime(),
  }
  return db.runTransaction(async tx => {
    const [root, old] = await tx.getAll(ref, feedback)
    if (root.data()?.classId !== project.classId || (data.feedbackId && (!old.exists || old.data().teacherUid !== actor.uid))) denied()
    if (old.exists) tx.create(feedback.collection('edits').doc(), { ...old.data(), supersededAt: serverTime() })
    tx.set(feedback, {
      ...value,
      ...(old.exists
        ? (old.data().submissionVersion == null ? {} : { submissionVersion: old.data().submissionVersion })
        : { submissionVersion: root.data().submissionVersion ?? 0 }),
      createdAt: old.data()?.createdAt ?? serverTime(),
    })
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

function assessmentForEditing(version, published, draft) {
  const current = matchesPublishedVersion(version, published) ? published : null
  if (draft?.submissionVersion === version && draft.published === false &&
    (!current || sameRubric(rubricFromAssessment(draft), rubricFromAssessment(current)))) return draft
  return current
}

export async function readAssessmentVersion(db, actor, data) {
  if (actor.role !== 'teacher') denied()
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const version = data.submissionVersion
  if (!Number.isInteger(version) || !Number.isInteger(project.submissionVersion) ||
    version < 1 || version > project.submissionVersion) invalid('제출 버전을 확인하세요.')
  const assessments = ref.collection('assessments')
  const latest = version === project.submissionVersion
  const [current, selected] = await Promise.all([
    assessments.doc('current').get(),
    (latest ? assessments.doc('draft') : ref.collection('assessmentResults').doc(String(version))).get(),
  ])
  const published = current.data()
  const recorded = selected.data()
  return { assessment: latest ? assessmentForEditing(version, published, recorded)
    : matchesPublishedVersion(version, recorded) ? recorded
      : matchesPublishedVersion(version, published) ? published : null }
}

export async function writeAssessment(db, actor, data) {
  if (actor.role !== 'teacher') denied()
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const finalFeedback = text(data.finalFeedback ?? '', 3000)
  const published = data.publish === true
  const assessments = ref.collection('assessments')
  const currentRef = assessments.doc('current')
  const draftRef = assessments.doc('draft')
  const classRef = db.collection('todaysFitClasses').doc(project.classId)
  await db.runTransaction(async tx => {
    const [rootDoc, currentDoc, draftDoc, classDoc] = await tx.getAll(ref, currentRef, draftRef, classRef)
    const root = rootDoc.data()
    if (!canAssessSubmission(root)) invalid('제출된 버전을 먼저 확인하세요.')
    if (root.submissionVersion !== (data.submissionVersion ?? project.submissionVersion)) conflict('제출 버전이 바뀌었습니다. 최신 기록을 다시 열어 주세요.')
    const previous = currentDoc.data()
    const saved = assessmentForEditing(root.submissionVersion, previous, draftDoc.data())
    const rubric = rubricFromAssessment(saved) ?? classDoc.data()?.rubric ?? defaultRubric
    if (data.expectedRubric !== undefined && !sameRubric(data.expectedRubric, rubric)) conflict('학급 평가 기준이 바뀌었습니다. 학급 현황을 새로고침해 주세요.')
    if (!Array.isArray(data.levels) || data.levels.length !== rubric.length) invalid('각 영역의 점수와 근거를 입력하세요.')
    const entries = data.levels.map((item, i) => {
      const score = Number(item.score ?? item.level)
      if (!Number.isInteger(score) || score < 0 || score > rubric[i].points) invalid('평가 점수는 0점부터 영역 배점 사이의 정수여야 합니다.')
      return { ...rubric[i], score, level: score, rationale: text(item.rationale, 1600, true) }
    })
    if (published && previous?.published === true && previous.submissionVersion !== root.submissionVersion) {
      const knownVersion = Number.isInteger(previous.submissionVersion) && previous.submissionVersion > 0
      const archiveRef = ref.collection('assessmentResults').doc(knownVersion ? String(previous.submissionVersion) : 'legacy-unversioned')
      if (!(await tx.get(archiveRef)).exists) tx.create(archiveRef, previous)
    }
    const totalScore = entries.reduce((sum, item) => sum + item.score, 0)
    const maxScore = entries.reduce((sum, item) => sum + item.points, 0)
    const snapshot = {
      entries, totalScore, maxScore, percentage: maxScore ? Math.round(totalScore / maxScore * 10000) / 100 : 0,
      finalFeedback, teacherUid: actor.uid, published, submissionVersion: root.submissionVersion, updatedAt: serverTime(),
    }
    tx.set(draftRef, snapshot)
    if (published) {
      tx.set(currentRef, { ...snapshot, publishedAt: serverTime() })
      tx.set(ref.collection('assessmentResults').doc(String(root.submissionVersion)), { ...snapshot, publishedAt: serverTime() })
      tx.update(ref, { status: 'completed', revision: root.revision + 1, updatedAt: serverTime(), inboxVersion: FieldValue.increment(1) })
    }
  })
  return { published }
}
