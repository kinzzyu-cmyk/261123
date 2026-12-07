import { recommendLooks } from './recommendation.js'
import { interpretationKeys, isControlledExperiment, labEvidence, observationKeys, readLabSnapshot } from './fitLab.js'
import { scenarioForProject } from './scenarios.js'
import {
  briefFields, card, comparisonTable, conditionLabels, conditionsForDisplay, display, escape,
  hemComparison, imageSlot, labFields, list, lookSketch, modifiedLook, palette, peerFields, slots, studioFields,
} from './fitViews.js'

export function conditionRows(a, b) {
  return Object.entries(conditionLabels).map(([key, label]) => ({
    label, a: conditionsForDisplay(a)[key], b: conditionsForDisplay(b)[key], changed: a[key] !== b[key],
  }))
}

export function recommendationBase(project) {
  return project.recommendationGenerated ? recommendLooks(project.recommendedConditions ?? project.conditions)[project.studio.selectedLook] : null
}

export const firstDesignFields = { ...slots, silhouette: '예상 실루엣', reason: '선택 이유' }
const firstFields = { ...firstDesignFields, prediction: '예상 변화', predictionReason: '예측 이유' }
const reviewFields = {
  decision: '학생의 판단', decisionReason: '판단 이유', consideredCondition: '고려한 조건',
  modifiedDetail: '수정한 디테일', expectedEffect: '기대 효과', needsTest: '실제 착용으로 확인할 사항',
}

export function firstFit(project) {
  const { firstFit: fit } = project
  return imageSlot(fit.imageId, '학생의 첫 번째 코디 도식 또는 참고 이미지') +
    list({ ...fit, ...project.savedPrediction }, firstFields) + palette(fit.mainColor, fit.accentColor)
}

export function finalBoardGaps(project) {
  const { brief, firstFit: first, studio, review, completedSteps } = project
  const { saved, comparison, notes } = labEvidence(project)
  const base = recommendationBase(project)
  const hasText = value => typeof value === 'string' && Boolean(value.trim())
  const filled = (section, fields) => Object.keys(fields).every(key => hasText(section[key]))
  return [
    ['brief', '학습자 코드 또는 별명과 의뢰 분석', completedSteps.includes('brief') && filled(brief, briefFields) && [project.learner.code, project.learner.alias].some(hasText)],
    ['first-fit', '첫 코디의 품목·실루엣·선택 이유와 사전 예측', completedSteps.includes('first-fit') && filled(first, firstDesignFields)],
    ['recommendation', '입력 조건을 반영한 추천 결과', project.recommendationGenerated],
    ['lab', '걷는 시간만 다르게 설정한 A/B 관찰 기록', completedSteps.includes('lab') && saved && isControlledExperiment(comparison) && filled(notes, labFields)],
    ['studio', '자작 의상 배치, 수정 근거 및 수정 후 도식', completedSteps.includes('studio') &&
      Boolean(studio.imageId) && Boolean(base && modifiedLook(project, base).works.length) && filled(studio, studioFields)],
    ['review', '추천에 대한 판단, 동료 피드백과 반영 이유, 최종 성찰', completedSteps.includes('review') &&
      ['decision', 'decisionReason', 'finalReflection', ...Object.keys(peerFields)].every(key => hasText(review[key]))],
  ].filter(([, , ready]) => !ready)
}

export function presentationOutline(project) {
  const { notes, saved } = labEvidence(project)
  const { brief, studio, review } = project
  return [
    ['0–15초 · 의뢰 조건', brief.designProblem || brief.impression],
    ['15–30초 · 비교 관찰', saved && project.completedSteps.includes('lab') ? notes.observation : ''],
    ['30–45초 · 수정 선택과 근거', studio.replaceReason || review.decisionReason],
    ['45–60초 · 실제로 확인할 점', review.needsTest || (saved && project.completedSteps.includes('lab') ? notes.needsTest : '')],
  ]
}

function outfitColumns(project, look) {
  if (!look) return [
    card('시스템 추천 · 수정 전', '<p class="muted">추천 생성 전</p>', 'outfit-panel outfit-before'),
    card('학생 디자인 · 수정 후', '<p class="muted">기준 코디 선택 전</p>', 'outfit-panel outfit-after'),
  ]
  const { works, items } = modifiedLook(project, look)
  return [
    card('시스템 추천 · 수정 전', `<p class="eyebrow">${look.number} · ${look.name}</p>
      <figure class="look-art outfit-plate">${lookSketch(look)}<figcaption>시스템 참고 도식</figcaption></figure>
      ${palette(...look.colors)}${list({ ...look.items, silhouette: look.silhouette }, { ...slots, silhouette: '실루엣' })}<p>${escape(look.reason)}</p>`, 'outfit-panel outfit-before'),
    card('학생 디자인 · 수정 후', `<p class="eyebrow outfit-count">교체 ${works.length} · 유지 ${Object.keys(slots).length - works.length}</p>
      ${project.studio.imageId ? `<div class="outfit-plate">${imageSlot(project.studio.imageId, '학생이 첨부한 수정 후 코디 도식')}</div>` : '<div class="outfit-plate outfit-placeholder"><p>첨부한 수정 후 도식이 여기에 표시됩니다.</p></div>'}
      ${palette(project.studio.mainColor, project.studio.accentColor)}
      <div class="composition ${works.length ? 'has-work' : ''}">
      ${Object.entries(slots).map(([slot, title]) => {
        const replacement = works.find(entry => entry.slot === slot)
        return `<div class="composition-part ${replacement ? 'changed' : ''}"><strong>${title}</strong><span>${replacement ? '교체' : '유지'}</span>${replacement ? imageSlot(replacement.work.imageId, replacement.work.title) : ''}<p>${display(items[slot])}</p></div>`
      }).join('')}</div>
      <p class="muted">품목별 카드로 디자인의 배치와 교체를 표시합니다.</p>`, 'outfit-panel outfit-after'),
  ]
}

export function outfitComparison(project, look) {
  return `<div class="split outfit-pair">${outfitColumns(project, look).join('')}</div>`
}

function comparisonEvidence(project, evidence) {
  if (!project.completedSteps.includes('first-fit')) return '<p class="muted">사전 예측 저장 후 실험할 수 있습니다.</p>'
  const { a, b, comparison: experiment, saved, olderControlled, reconstructed } = evidence
  const recordLabel = olderControlled ? '마지막 통제 실험' : saved ? '마지막 저장 실험' : '저장 전 초안'
  return `<p><strong>${escape(experiment.a.number)}</strong> · ${recordLabel} · ${experiment.controlled ? (experiment.walkChanged ? '걷는 시간만 변경' : '걷는 시간이 동일함') : '조건 통제 미충족'}</p>
    ${comparisonTable(conditionRows(a, b))}
    ${comparisonTable(experiment.rows)}
    ${reconstructed ? '<p class="muted">이전 기록의 추천은 현재 규칙으로 복원했습니다.</p>' : ''}
    <p><strong>추천 근거 · A</strong> ${escape(experiment.a.reason)}</p>
    <p><strong>추천 근거 · B</strong> ${escape(experiment.b.reason)}</p>`
}

export function styleBoard(project, { demo = false } = {}) {
  const base = recommendationBase(project)
  const [before, after] = outfitColumns(project, base)
  const evidence = labEvidence(project)
  const completedExperiment = evidence.saved && project.completedSteps.includes('lab') && isControlledExperiment(evidence.comparison)
  const scenario = scenarioForProject(project)
  return `<article id="style-board" class="style-board" aria-label="개인 스타일 제안 보드">
    <header class="board-head"><div><p class="eyebrow">TODAY'S FIT · 개인 스타일 제안 보드</p><h2>오늘의 핏, 내가 고쳐 입는 의복</h2>
    ${demo ? '<p class="board-demo-label">발표용 가상 데모 데이터 · 실제 학생 기록 아님</p>' : ''}</div><p class="board-owner"><span>학습자</span> <strong>${display(project.learner.code || project.learner.alias)}</strong></p></header>
    <div class="board-grid">
      <div class="board-column--before">${before}${card('디자인 수정 이유', list(project.studio, studioFields) + list(project.review, reviewFields))}</div>
      <div class="board-column--after">${after}${card('동료 피드백과 최종 성찰', list(project.review, { ...peerFields, finalReflection: '최종 성찰' }))}</div>
      <div class="board-column--brief">${card('최종 디자인 의뢰', `<p class="eyebrow">${scenario.english}</p><h3>${scenario.korean}</h3><p>${scenario.question}</p><p class="scenario-keywords">${scenario.requirements.join(' · ')}</p>`)}${card('의뢰인의 요구', list(project.brief, briefFields))}${card('최초 디자인 구상', firstFit(project))}</div>
      <div class="board-column--evidence">${card('추천 입력 데이터', project.recommendationGenerated ? list(conditionsForDisplay(project.recommendedConditions ?? project.conditions), conditionLabels) : '<p class="muted">추천 생성 전</p>')}
      ${card('A/B 비교 실험', completedExperiment ? comparisonEvidence(project, evidence) + list(evidence.notes, labFields)
        : '<p class="muted">현재 의뢰에서 완료한 통제 실험이 없습니다. 이전 실험은 FIT LAB 이력에 보관됩니다.</p>')}</div>
    </div></article>`
}

export function teacherEvidence(project) {
  const stageNames = { brief: '의뢰 분석', 'first-fit': '사전 예측', recommendation: '추천 생성', lab: '실험 기록', studio: '재설계', review: '피드백과 성찰', board: '보드 저장' }
  const evidence = labEvidence(project)
  const sections = [
    ['의뢰 조건 해석과 최초 디자인', list(project.brief, briefFields) + firstFit(project)],
    ['A/B 조건 통제, 변화와 유지, 학생 해석', comparisonEvidence(project, evidence) + list(evidence.notes, labFields)],
    ['자작 작품 활용 및 디자인 수정 근거', `<p>교체에 사용한 작품 ${Object.keys(project.studio.replacements).length}점</p>` + outfitComparison(project, recommendationBase(project)) + list(project.studio, studioFields)],
    ['추천 검토, 동료 피드백, 최종 성찰', list(project.review, { ...reviewFields, ...peerFields, finalReflection: '최종 성찰' })],
  ]
  return `<p><strong>학습자 코드</strong> ${display(project.learner.code || project.learner.alias)}</p>
    <p><strong>최근 학습 단계</strong> ${display(stageNames[project.lastRoute])}</p>
    <p><strong>완료 단계</strong> ${display(project.completedSteps.map(key => stageNames[key]).filter(Boolean).join(' · '))}</p>
    ${sections.map(([title, contents]) => `<details><summary>${title}</summary>${contents}</details>`).join('')}
    <details><summary>최종 스타일 제안 보드 보기</summary>${styleBoard(project)}</details>`
}

export function historyView(history = []) {
  if (!history.length) return '<p class="muted">저장한 실험이 없습니다.</p>'
  const labelsFor = keys => Object.fromEntries(keys.map(key => [key, labFields[key]]))
  return history.map(record => {
    const { timestamp, a, b, comparison, notes, prediction, reconstructed, ruleVersion } = readLabSnapshot(record)
    const compareHeader = `${comparison.a.number} · ${a.walkMinutes}분 / ${b.walkMinutes}분`
    return `<details><summary>${escape(new Date(timestamp).toLocaleString('ko-KR'))} · ${escape(compareHeader)} · ${isControlledExperiment(comparison) ? '통제 실험' : '탐색 기록'}</summary>
      ${comparisonTable(conditionRows(a, b))}
      ${comparisonTable([...comparison.rows, ...comparison.styleRows])}
      ${hemComparison(comparison)}
      <div class="split">
        ${card('학생의 사전 예측', prediction ? list(prediction, { prediction: '예상 변화', predictionReason: '예측 이유' }) : '<p>이전 형식의 실험 이력에는 예측이 따로 저장되지 않았습니다.</p>')}
        ${card('시스템 추천 근거', `<p class="muted">${reconstructed ? '이전 기록 · 현재 규칙으로 복원' : `저장 당시 규칙 버전 ${escape(ruleVersion)}`}</p><p><strong>A</strong> · ${escape(comparison.a.reason)}</p><p><strong>B</strong> · ${escape(comparison.b.reason)}</p>`)}
        ${card('학생의 실제 관찰', list(notes, labelsFor(observationKeys)))}
        ${card('학생의 개인 해석', list(notes, labelsFor(interpretationKeys)))}
      </div></details>`
  }).join('')
}
