import { assignedClass } from './accounts.mjs'
import { boundedArray, id, invalid } from './model.mjs'
import { feedbackResolution, matchesPublishedVersion, needsResubmissionHistory, submissionHeaders } from './feedbackStatus.mjs'

const stageNames = {
  home: '수업 시작', brief: 'DESIGN BRIEF · 의뢰 조건 분석', 'first-fit': 'MY FIRST FIT · 첫 코디와 사전 예측',
  recommendation: 'FIT RECOMMENDATION · 조건과 추천 결과', lab: 'FIT LAB · A/B 비교 실험',
  studio: 'MY DESIGN STUDIO · 자작 의상 재설계', review: 'DESIGN REVIEW · 피드백 및 성찰',
  board: 'MY STYLE BOARD · 최종 제안 보드',
}
const statusNames = {
  not_started: '미시작', in_progress: '진행 중', submitted: '제출 완료', revision_requested: '수정 요청',
  resubmitted: '재제출 완료', completed: '평가 완료',
}
const allowed = ['roster', 'progress', 'assessment', 'learning', 'feedback', 'summary']
const editableStatuses = new Set(['not_started', 'in_progress', 'revision_requested'])
const projectCollection = db => db.collection('todaysFitProjects')
const rows = snapshot => snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
const milliseconds = value => value?.toMillis?.() ?? (value ? new Date(value).getTime() : 0)

async function mapLimit(items, limit, operation) {
  const output = new Array(items.length)
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      output[index] = await operation(items[index], index)
    }
  }))
  return output
}

function flatten(value, prefix = '', output = []) {
  if (Array.isArray(value)) {
    if (!value.length) output.push({ item: prefix, content: '[]' })
    else value.forEach((entry, index) => flatten(entry, `${prefix}[${index}]`, output))
  } else if (value && typeof value === 'object' && !value.toDate) {
    const entries = Object.entries(value)
    if (!entries.length) output.push({ item: prefix, content: '{}' })
    else entries.forEach(([key, entry]) => flatten(entry, prefix ? `${prefix}.${key}` : key, output))
  } else {
    output.push({ item: prefix, content: value ?? '' })
  }
  return output
}

function draftStages(draft = {}) {
  return {
    brief: draft.brief ?? {},
    'first-fit': { firstFit: draft.firstFit ?? {}, savedPrediction: draft.savedPrediction ?? {} },
    recommendation: {
      conditions: draft.conditions ?? {}, recommendedConditions: draft.recommendedConditions ?? {},
      recommendationGenerated: draft.recommendationGenerated ?? false, selectedLook: draft.studio?.selectedLook ?? '',
    },
    lab: draft.lab ?? {}, studio: draft.studio ?? {}, review: draft.review ?? {},
    board: { completed: draft.completedSteps?.includes('board') ?? false },
  }
}

function assessmentStatus(project, assessment, hasDraft = false) {
  if (matchesVersion(project, assessment)) return '평가 완료'
  if (hasDraft) return '평가 초안'
  if (assessment?.published === true) return '최신 제출 미평가'
  return '미평가'
}

const matchesVersion = (project, assessment) => matchesPublishedVersion(project.submissionVersion, assessment)
const latestDraft = (project, draft) => draft?.published === false && draft.submissionVersion === project.submissionVersion

function exportedAssessment(assessment) {
  const { submissionVersion, publishedAt, finalFeedback, totalScore, maxScore, percentage } = assessment
  const entries = (assessment.entries ?? []).map(({ label, points, score, level, rationale }) => ({ label, points, score, level, rationale }))
  return { published: true, submissionVersion, publishedAt, finalFeedback, totalScore, maxScore, percentage, entries }
}

async function baseData(db, actor, data) {
  const group = await assignedClass(db, actor, data.classId)
  if (!allowed.includes(data.type)) invalid('내보내기 유형을 확인해 주세요.')
  const requested = data.studentUids === undefined ? null : new Set(boundedArray(data.studentUids, 50).map(id))
  const [studentSnapshot, projectSnapshot] = await Promise.all([
    db.collection('todaysFitUsers').where('classId', '==', group.id).get(),
    data.type === 'roster' ? null : projectCollection(db).where('classId', '==', group.id).get(),
  ])
  const students = rows(studentSnapshot).filter(student => !requested || requested.has(student.id))
  const studentIds = new Set(students.map(student => student.id))
  const projects = projectSnapshot ? rows(projectSnapshot).filter(project => studentIds.has(project.ownerUid)) : []
  const profiles = new Map(students.map(student => [student.id, student]))
  const common = (student, project = {}) => ({
    studentCode: student.studentCode ?? '', alias: student.alias ?? '', className: group.name ?? '',
    grade: student.grade ?? '', number: student.number ?? '', active: student.active === true,
    createdAt: student.createdAt ?? null, projectId: project.id ?? '', submissionVersion: project.submissionVersion ?? '',
    submittedAt: project.submittedAt ?? null, stageName: stageNames[project.currentStage] ?? stageNames.home,
    progress: project.progress ?? '', statusName: statusNames[project.status] ?? statusNames.not_started,
    lastAccessAt: project.lastAccessAt ?? null, updatedAt: project.updatedAt ?? null,
  })
  return { group, students, projects, profiles, common }
}

async function assessmentSnapshots(ref) {
  const [current, draft, history] = await Promise.all([
    ref.collection('assessments').doc('current').get(), ref.collection('assessments').doc('draft').get(),
    ref.collection('assessmentResults').get(),
  ])
  const published = rows(history).filter(item => item.published === true)
  const currentData = current.data()
  if (currentData?.published === true && !published.some(item => item.submissionVersion === currentData.submissionVersion)) published.push(currentData)
  return { published, draft: draft.data() }
}

async function latestAssessment(ref, project) {
  if (!(project.submissionVersion > 0)) return { assessment: null, status: '미평가' }
  const [current, draft] = await Promise.all([
    ref.collection('assessments').doc('current').get(), ref.collection('assessments').doc('draft').get(),
  ])
  return {
    assessment: matchesVersion(project, current.data()) ? exportedAssessment(current.data()) : null,
    status: assessmentStatus(project, current.data(), latestDraft(project, draft.data())),
  }
}
export async function classExport(db, actor, data) {
  const base = await baseData(db, actor, data)
  const { group, students, projects, profiles, common } = base
  if (data.type === 'roster') return { className: group.name, records: students.map(student => common(student)) }
  if (data.type === 'progress') {
    const candidates = students.flatMap(student => {
      const owned = projects.filter(project => project.ownerUid === student.id)
      return owned.length ? owned.map(project => ({ student, project })) : [{ student, project: null }]
    })
    const records = await mapLimit(candidates, 8, async ({ student, project }) => {
      if (!project) return { ...common(student), assessmentStatus: '미평가' }
      const result = await latestAssessment(projectCollection(db).doc(project.id), project)
      return { ...common(student, project), assessmentStatus: result.status }
    })
    return { className: group.name, records }
  }
  if (data.type === 'assessment') {
    const nested = await mapLimit(projects, 8, async project => {
      const student = profiles.get(project.ownerUid)
      if (!(project.submissionVersion > 0)) return [{ ...common(student, project), assessment: null, assessmentStatus: '미평가' }]
      const ref = projectCollection(db).doc(project.id)
      const [snapshots, submissions] = await Promise.all([
        assessmentSnapshots(ref), ref.collection('submissions').select('version', 'submittedAt').get(),
      ])
      const submittedByVersion = new Map(rows(submissions).map(item => [item.version, item.submittedAt]))
      const published = snapshots.published.map(assessment => ({
        ...common(student, { ...project, submissionVersion: assessment.submissionVersion }), assessment: exportedAssessment(assessment),
        assessmentStatus: '평가 완료', submittedAt: submittedByVersion.get(assessment.submissionVersion) ?? null,
      }))
      if (!snapshots.published.some(assessment => matchesVersion(project, assessment))) {
        published.push({ ...common(student, project), assessment: null, assessmentStatus: assessmentStatus(project,
          snapshots.published[0], latestDraft(project, snapshots.draft)) })
      }
      return published
    })
    return { className: group.name, records: nested.flat() }
  }
  if (data.type === 'learning') {
    const nested = await mapLimit(projects, 4, async project => {
      const ref = projectCollection(db).doc(project.id)
      const student = profiles.get(project.ownerUid)
      const submissions = rows(await ref.collection('submissions').orderBy('version', 'asc').get())
      const records = []
      for (const submission of submissions) {
        for (const [stageId, payload] of Object.entries(draftStages(submission.draft))) {
          for (const entry of flatten(payload)) records.push({
            ...common(student, project), submissionVersion: submission.version, stageName: stageNames[stageId],
            item: entry.item, content: entry.content, savedAt: submission.submittedAt,
          })
        }
      }
      if (!submissions.length || editableStatuses.has(project.status)) {
        const stages = rows(await ref.collection('stages').get())
        for (const stage of stages) for (const entry of flatten(stage.payload)) records.push({
          ...common(student, project), submissionVersion: project.submissionVersion ? `${project.submissionVersion} 이후 초안` : '',
          stageName: stageNames[stage.id] ?? stage.id, item: entry.item, content: entry.content, savedAt: stage.updatedAt ?? project.updatedAt,
        })
      }
      return records
    })
    return { className: group.name, records: nested.flat() }
  }
  if (data.type === 'feedback') {
    const nested = await mapLimit(projects, 8, async project => {
      const ref = projectCollection(db).doc(project.id)
      const student = profiles.get(project.ownerUid)
      const feedback = rows(await ref.collection('feedback').get())
      if (!feedback.length) return []
      const [responses, evaluation, versions] = await Promise.all([
        ref.collection('responses').get(),
        project.submissionVersion > 0 ? ref.collection('assessments').doc('current').get() : null,
        needsResubmissionHistory(project, feedback) ? submissionHeaders(ref) : [],
      ])
      const responseMap = new Map(rows(responses).map(response => [response.id, response]))
      return feedback.map(item => {
        const response = responseMap.get(item.id)
        const { insight, adoption, change, reason, updatedAt } = response ?? {}
        return {
          ...common(student, project), submissionVersion: item.submissionVersion ?? '', stageName: stageNames[item.stageId] ?? item.stageId,
          feedbackId: item.id, feedbackType: item.feedbackType ?? '', feedbackText: item.feedbackText ?? '',
          createdAt: item.createdAt ?? item.updatedAt, readAt: item.readAt ?? null,
          revisionRequested: item.revisionRequested === true, resubmitRequired: item.resubmitRequired === true,
          ...feedbackResolution(item, project, versions, evaluation?.data()),
          response: response ? { insight, adoption, change, reason, updatedAt } : null,
        }
      })
    })
    return { className: group.name, records: nested.flat() }
  }
  const records = await mapLimit(students, 8, async student => {
    const owned = projects.filter(project => project.ownerUid === student.id)
    const project = owned.sort((a, b) => milliseconds(b.updatedAt) - milliseconds(a.updatedAt) ||
      milliseconds(b.createdAt) - milliseconds(a.createdAt) || Number(b.id === student.activeProjectId) - Number(a.id === student.activeProjectId))[0]
    if (!project) return { ...common(student), hasFeedback: false, hasResponse: false, assessmentStatus: '미평가', assessment: null }
    const ref = projectCollection(db).doc(project.id)
    const [feedback, responses, result] = await Promise.all([
      ref.collection('feedback').limit(1).get(), ref.collection('responses').limit(1).get(), latestAssessment(ref, project),
    ])
    return {
      ...common(student, project), hasFeedback: !feedback.empty, hasResponse: !responses.empty,
      assessment: result.assessment, assessmentStatus: result.status,
    }
  })
  return { className: group.name, records }
}

export const exportInternals = { flatten, draftStages, assessmentStatus }
