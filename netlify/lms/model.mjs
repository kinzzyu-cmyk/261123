import { isDeepStrictEqual } from 'node:util'
import { createProject } from '../../src/projectStore.js'
import { labEvidence, saveLabSnapshot } from '../../src/fitLab.js'
import { normalizeConditions, recommendLooks, RECOMMENDATION_RULE_VERSION } from '../../src/recommendation.js'
import { finalBoardGaps } from '../../src/portfolio.js'
import { isLocalImage } from '../../src/lms/imageRefs.js'
import { modifiedLook, slots } from '../../src/fitViews.js'

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
export const stages = ['home', 'brief', 'first-fit', 'recommendation', 'lab', 'studio', 'review', 'board']
export const feedbackTypes = ['칭찬 및 강점', '추가 탐구 질문', '디자인 개선 제안', '수정 요청', '최종 종합 피드백']
export const editable = status => ['not_started', 'in_progress', 'revision_requested'].includes(status)
export const invalid = message => { throw new HttpError(400, message) }
export const denied = () => { throw new HttpError(403, '이 기록에 접근할 권한이 없습니다.') }
export const conflict = message => { throw new HttpError(409, message ?? '다른 기기에서 먼저 저장했습니다. 서버 기록을 다시 불러와 주세요.') }

export function text(value, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) invalid('입력 내용을 확인해 주세요.')
  return value
}
export function id(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) invalid('기록 식별자가 올바르지 않습니다.')
  return value
}
export function cloudImageId(value) {
  if (value === '') return ''
  if (typeof value !== 'string' || !/^[a-f0-9]{32}$/.test(value)) invalid('이미지 식별자가 올바르지 않습니다.')
  return value
}
export const imageId = value => isLocalImage(value) ? value : cloudImageId(value)
export function boundedArray(value, maximum) {
  if (!Array.isArray(value) || value.length > maximum) invalid(`한 번에 최대 ${maximum}개까지 처리할 수 있습니다.`)
  return value
}
const take = (value, example) => Object.fromEntries(Object.entries(example)
  .filter(([, fallback]) => typeof fallback === 'string')
  .map(([key]) => [key, text(value?.[key] ?? '', 600)]))
const palette = value => /^#[a-f0-9]{6}$/i.test(value) ? value : '#d8c9b5'
const lookIndex = value => [0, 1, 2].includes(value) ? value : 0

export function cleanDraft(raw, project, profile, previous = {}) {
  if (!raw || typeof raw !== 'object') invalid('프로젝트 입력이 없습니다.')
  const origin = createProject()
  const firstFit = { ...take(raw.firstFit, origin.firstFit), mainColor: palette(raw.firstFit?.mainColor),
    accentColor: palette(raw.firstFit?.accentColor), imageId: imageId(raw.firstFit?.imageId ?? '') }
  const savedPrediction = previous['first-fit']?.savedPrediction ?? (raw.savedPrediction ? {
    prediction: text(raw.savedPrediction.prediction, 600, true), predictionReason: text(raw.savedPrediction.predictionReason, 600, true),
  } : null)
  const conditions = normalizeConditions(raw.conditions)
  const recommendedConditions = raw.recommendationGenerated && savedPrediction ? normalizeConditions(raw.recommendedConditions) : null
  const works = boundedArray(raw.studio?.works ?? [], 20).map(work => ({
    ...take(work, { title: '', color: '', silhouette: '', feature: '', tpo: '' }),
    id: id(work.id), type: text(work.type, 30, true), imageId: imageId(work.imageId),
    permission: work.permission === true,
  }))
  if (new Set(works.map(work => work.id)).size !== works.length ||
    works.some(work => !work.title.trim() || !work.permission || !work.imageId || ![...Object.values(slots), '원피스'].includes(work.type))) {
    invalid('등록 작품의 품목, 제목, 이미지 및 사용 허락을 확인하세요.')
  }
  const replacementSlots = {}
  for (const [slot, type] of Object.entries(slots)) {
    const work = works.find(item => item.id === raw.studio?.replacements?.[slot])
    if (work && (work.type === type || (slot === 'top' && work.type === '원피스'))) replacementSlots[slot] = work.id
  }
  const lab = {
    ...take(raw.lab, origin.lab), a: normalizeConditions(raw.lab?.a), b: normalizeConditions(raw.lab?.b),
    selectedLook: lookIndex(raw.lab?.selectedLook), unlocked: raw.lab?.unlocked === true,
  }
  const notes = take({}, origin.lab)
  const earlier = previous.lab?.history ?? []
  const existing = new Set(earlier.map(record => record.timestamp))
  const additions = boundedArray(raw.lab?.history ?? [], 30).flatMap(record => {
    const timestamp = record?.timestamp
    if (typeof timestamp !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(timestamp)) invalid('실험 기록 시간이 올바르지 않습니다.')
    if (existing.has(timestamp)) return []
    existing.add(timestamp)
    return saveLabSnapshot({
      firstFit, savedPrediction, lab: {
        ...take(record.notes ?? { ...record.observation, ...record.interpretation }, notes),
        a: record.a, b: record.b, selectedLook: lookIndex(record.selectedLook), unlocked: record.mode === 'extended',
      },
    }, timestamp)
  })
  lab.history = [...additions, ...earlier].slice(0, 30)
  const next = {
    ...origin, id: project.id, createdAt: project.createdAt?.toDate?.().toISOString() ?? origin.createdAt,
    lastRoute: stages.includes(raw.lastRoute) ? raw.lastRoute : 'brief',
    learner: { code: profile.studentCode, alias: profile.alias },
    brief: take(raw.brief, origin.brief), firstFit, savedPrediction, conditions, recommendedConditions, lab,
    recommendationGenerated: Boolean(recommendedConditions),
    studio: {
      ...take(raw.studio, origin.studio), works, replacements: replacementSlots, selectedLook: lookIndex(raw.studio?.selectedLook),
      replacementSlot: Object.hasOwn(slots, raw.studio?.replacementSlot) ? raw.studio.replacementSlot : 'outer',
      selectedWorkId: works.some(work => work.id === raw.studio?.selectedWorkId) ? raw.studio.selectedWorkId : '',
      imageId: imageId(raw.studio?.imageId ?? ''), mainColor: palette(raw.studio?.mainColor), accentColor: palette(raw.studio?.accentColor),
    },
    review: take(raw.review, origin.review),
    completedSteps: stages.slice(1).filter(stage => Array.isArray(raw.completedSteps) && raw.completedSteps.includes(stage)),
  }
  if (!['', '수용', '수정', '보류'].includes(next.review.decision)) invalid('추천에 대한 판단을 다시 선택해 주세요.')
  const gaps = new Set(finalBoardGaps(next).map(([stage]) => stage))
  next.completedSteps = next.completedSteps.filter(stage => !gaps.has(stage) && (stage !== 'board' || !gaps.size))
  return next
}

export function stagePayloads(draft) {
  const recommendations = draft.recommendationGenerated ? recommendLooks(draft.recommendedConditions) : []
  const base = recommendations[draft.studio.selectedLook]
  const evidence = labEvidence(draft)
  return {
    home: { currentStage: draft.lastRoute },
    brief: draft.brief,
    'first-fit': { firstFit: draft.firstFit, savedPrediction: draft.savedPrediction },
    recommendation: { conditions: draft.conditions, recommendedConditions: draft.recommendedConditions,
      recommendationGenerated: draft.recommendationGenerated, recommendations, selectedLook: draft.studio.selectedLook, ruleVersion: RECOMMENDATION_RULE_VERSION },
    lab: draft.lab,
    studio: { ...draft.studio, before: base?.items ?? null, after: base ? modifiedLook(draft, base).items : null },
    review: draft.review,
    board: { complete: draft.completedSteps.includes('board'), experiment: draft.completedSteps.includes('lab') && evidence.saved ? evidence.timestamp : null },
  }
}

export function asDraft(project, payloads, profile) {
  const draft = createProject()
  return {
    ...draft, id: project.id, lastRoute: project.currentStage ?? 'brief', completedSteps: project.completedStages ?? [],
    createdAt: project.createdAt?.toDate?.().toISOString() ?? draft.createdAt,
    updatedAt: project.updatedAt?.toDate?.().toISOString() ?? draft.updatedAt,
    learner: { code: profile.studentCode, alias: profile.alias },
    brief: { ...draft.brief, ...payloads.brief },
    ...payloads['first-fit'],
    ...(payloads.recommendation ? {
      conditions: payloads.recommendation.conditions, recommendedConditions: payloads.recommendation.recommendedConditions,
      recommendationGenerated: payloads.recommendation.recommendationGenerated,
    } : {}),
    lab: { ...draft.lab, ...payloads.lab }, studio: { ...draft.studio, ...payloads.studio }, review: { ...draft.review, ...payloads.review },
  }
}

export function assetIds(draft) {
  return [...new Set([draft.firstFit?.imageId, draft.studio?.imageId, ...(draft.studio?.works ?? []).map(work => work.imageId)].filter(Boolean))]
}
export const samePayload = (stored, draft) => isDeepStrictEqual(stored?.payload, draft)
export const statusForSave = status => status === 'not_started' ? 'in_progress' : status
export function statusForSubmit(status, version) {
  if (!editable(status)) conflict('현재 제출 상태에서는 수정할 수 없습니다. 교사에게 수정 요청을 문의하세요.')
  return version ? 'resubmitted' : 'submitted'
}
