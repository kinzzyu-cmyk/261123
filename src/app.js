import './fit.css'
import { CONDITION_OPTIONS, LONG_WALK_MINUTES, recommendLooks } from './recommendation.js'
import { defaultLabConditions, isControlledExperiment, labConditions, labDraft, matchesLabScenario, saveLabSnapshot } from './fitLab.js'
import { WorkspaceConflict, archiveActive, createId, createProject, getImage, imageSignatureMatches, loadWorkspace, putImage, resetActive, saveWorkspace, validateImage } from './projectStore.js'
import { createDemoSession, demoHints } from './demo.js'
import {
  briefFields, button, card, comparisonTable, conditionLabels, display, escape, headings, hemComparison,
  home, imageSlot, labFields, label, list, lookCard, palette, peerFields, pick, routes, rubric, select, sketch, slots, studioFields,
} from './fitViews.js'
import { SCENARIOS, scenarioById, scenarioConditions, scenarioForProject } from './scenarios.js'
import { finalBoardGaps, firstDesignFields, historyView, outfitComparison, presentationOutline, recommendationBase, styleBoard, teacherEvidence } from './portfolio.js'
import { createDraftSaver } from './lms/draftSaver.js'
import { isLocalImage } from './lms/imageRefs.js'
import { loginPanel, mountStudent, mountTeacher, statusName } from './lms/views.js'
import { printPortfolio } from './printPortfolio.js'

const demoMode = new URLSearchParams(location.search).get('demo') === '1'
const demoSession = demoMode ? createDemoSession() : null
const localPractice = __LOCAL_PRACTICE__ && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const managed = !demoMode && !localPractice
const workspace = demoSession?.workspace ?? (managed ? { active: createProject(), archived: [] } : loadWorkspace())
const fetchImage = demoSession?.getImage ?? getImage
const saveImage = demoSession?.putImage ?? putImage
const appRoutes = demoMode ? routes.filter(([id]) => id !== 'teacher') : routes
const current = () => workspace.active
const content = document.querySelector('#content')
const navigation = document.querySelector('#navigation')
const mainSteps = routes.slice(1, -1).map(([id]) => id)
const lookChoices = [[0, 'LOOK 01 · CLASSIC FORMAL'], [1, 'LOOK 02 · SMART COMFORT'], [2, 'LOOK 03 · CREATIVE POINT']]
const predictionQuestion = '걷는 시간이 10분에서 60분으로 늘어나면 어떤 의복 디테일을 바꾸는 것이 좋을까요?'
const gated = '<p class="notice">나의 첫 코디와 사전 예측을 먼저 저장해 주세요. <a href="#first-fit">사전 예측 작성하기</a></p>'
let route = 'home'
let teacherId = ''
let toastTimer
const assetUrls = new Map()
let accountRole = __FIREBASE_ACCESS_ENABLED__ ? 'pending' : 'local'
let lms, session, detail, saver
let lmsState = __DEPLOY_PREVIEW__ ? 'preview' : __FIREBASE_ACCESS_ENABLED__ ? 'loading' : 'unconfigured'
let saveState = 'idle'
let lastSaved = ''
let loginError = ''
let loginPending = false
let retrySession = false
let submitting = false
let opening = false
let authEpoch = 0

const canRecommend = () => current().completedSteps.includes('first-fit')
const canReviewLocal = () => localPractice && !demoMode && (accountRole === 'local' || accountRole === 'admin')
const studentActive = () => session?.role === 'student' && Boolean(detail)
const localImageKey = (projectId, id) => `lms:${session.uid}:${projectId}:${id}`
const localImageNotice = '<p class="notice">이미지 파일은 이 브라우저에 보관됩니다. 학습 기록과 진행률은 서버에 저장됩니다. 교사에게 이미지를 전달하려면 파일 또는 보드 PDF를 내려받아 학교에서 정한 방식으로 제출하세요.</p>'
const editable = () => !managed || studentActive() && ['not_started', 'in_progress', 'revision_requested'].includes(detail.project.status)
const encodePath = path => `data-path="${path}"`

const projectStatusGuidance = {
  not_started: '현재 디자인 프로젝트를 진행하고 있습니다. 작성한 내용을 저장하고 학습을 이어갈 수 있습니다.',
  in_progress: '현재 디자인 프로젝트를 진행하고 있습니다. 작성한 내용을 저장하고 학습을 이어갈 수 있습니다.',
  submitted: '최종 디자인 제안서가 제출되었습니다. 담당 교사의 피드백 및 평가를 기다려 주세요.',
  revision_requested: '담당 교사가 디자인 수정 및 보완을 요청하였습니다. 피드백을 확인한 후 수정하여 다시 제출해 주세요.',
  resubmitted: '수정한 디자인 제안서가 다시 제출되었습니다. 담당 교사의 확인을 기다려 주세요.',
  completed: '디자인 프로젝트의 평가가 완료되었습니다. 선생님의 피드백과 공개된 평가 결과를 확인해 주세요.',
}

const requirementOptions = ['전문성', '신뢰감', '활동성', '심미성', '편안함', '개성', '실용성', '단정함', '보온성', '통기성']
const constraintOptions = ['작품·포트폴리오 운반', '대중교통 이동', '장시간 걷기', '발표 동작', '날씨 변화', '수납 필요', '구김 관리']
const garmentOptions = {
  top: ['기본 셔츠', '칼라 셔츠', '니트 톱', '블라우스', '슬리브리스', '없음'],
  bottom: ['스트레이트 슬랙스', '와이드 팬츠', '테이퍼드 팬츠', '미디 스커트', '롱 스커트', '없음'],
  outer: ['테일러드 재킷', '카디건', '블루종', '트렌치코트', '베스트', '없음'],
  shoes: ['로퍼', '플랫 슈즈', '스니커즈', '앵클부츠', '더비 슈즈'],
  accessory: ['포트폴리오 백', '토트백', '크로스 백', '백팩', '브로치', '없음'],
}
const silhouetteOptions = ['H라인', 'A라인', 'X라인', 'I라인', '오버사이즈']
const priorityOptions = ['전문적인 인상', '움직임의 편안함', '전공자로서의 개성', '날씨 대응', '수납과 실용성']
const labElementOptions = ['상의', '하의', '겉옷', '신발', '액세서리', '실루엣', '주조색', '강조색']

const tokens = value => String(value ?? '').split(' · ').map(item => item.trim()).filter(Boolean)

function choiceField(path, title, options, { multiple = false, maximum, other = false } = {}) {
  const value = String(pick(current(), path) ?? '')
  const selected = new Set(tokens(value))
  const matched = multiple ? [...selected].every(option => options.includes(option)) : !value || options.includes(value)
  const controls = options.map(option => {
    const item = String(option)
    const checked = matched && (multiple ? selected.has(item) : value === item)
    const binding = multiple ? `data-multi-path="${path}"` : encodePath(path)
    return `<label><input type="${multiple ? 'checkbox' : 'radio'}" name="choice-${escape(path)}" ${binding} value="${escape(item)}"${checked ? ' checked' : ''}><span>${escape(item)}</span></label>`
  }).join('')
  return `<fieldset class="choice-field"${maximum ? ` data-choice-limit="${maximum}"` : ''}><legend>${escape(title)}</legend>
    ${maximum ? `<p>최대 ${maximum}개까지 선택할 수 있습니다.</p>` : ''}<div class="chips">${controls}</div>
    ${other ? `<details${!matched ? ' open' : ''}><summary>기타 · 직접 입력</summary>
      ${label(!matched ? '기존 기록 · 직접 입력' : '직접 입력 · 목록 선택을 대신합니다',
      `<textarea data-choice-other="${path}" rows="2" maxlength="600">${!matched ? escape(value) : ''}</textarea>`)}</details>`
      : value && !matched ? `<p class="legacy-answer"><strong>기존 기록</strong> ${escape(value)}</p>` : ''}</fieldset>`
}

function selectField(path, title, options, placeholder = '선택하세요') {
  const value = String(pick(current(), path) ?? '')
  const legacy = value && !options.includes(value) ? [[value, `기존 기록 · ${value}`]] : []
  return label(title, select([['', placeholder], ...legacy, ...options], value, encodePath(path)))
}

function scenarioCards() {
  const active = scenarioForProject(current())
  return `<section class="scenario-picker" aria-labelledby="scenario-title"><div class="section-intro"><p class="eyebrow">CHOOSE YOUR BRIEF</p><h2 id="scenario-title">디자인 의뢰 시나리오</h2><p>카드 전체를 눌러 이번 프로젝트의 의뢰를 선택하세요.</p></div>
    <div class="scenario-grid">${SCENARIOS.map(item => `<button type="button" class="scenario-card" data-action="select-scenario:${item.id}" aria-pressed="${item.id === active.id}">
      <span class="scenario-image scenario-image--${item.id}" aria-hidden="true"><img src="${import.meta.env.BASE_URL}fit-editorial.jpg" alt=""></span>
      <span class="scenario-copy"><span class="scenario-number">SCENARIO ${item.number}</span><strong>${item.english}</strong><b>${item.korean}</b><span>${item.situation}</span>
      <small>${item.requirements.join(' · ')}</small></span><i aria-hidden="true">✓</i></button>`).join('')}</div></section>`
}

function field(path, title, type = 'text', placeholder = '') {
  const value = escape(pick(current(), path))
  const control = type === 'textarea'
    ? `<textarea ${encodePath(path)} rows="3" maxlength="600" placeholder="${escape(placeholder)}">${value}</textarea>`
    : `<input type="${type}" ${encodePath(path)} maxlength="${path.startsWith('learner.') ? 24 : 160}" value="${value}" placeholder="${escape(placeholder)}"${managed && path.startsWith('learner.') ? ' readonly' : ''}>`
  return label(title, control)
}

function fields(group, schema, type = 'textarea') {
  return Object.entries(schema).map(([key, title]) => field(`${group}.${key}`, title, type)).join('')
}

function conditionFields(path, isLab = false) {
  const { lab } = current()
  const c = isLab ? labConditions(lab)[path.split('.').at(-1)] : pick(current(), path)
  const entries = Object.entries(conditionLabels).filter(([key]) => isLab ? (lab.unlocked || key === 'walkMinutes') : key !== 'purpose')
  return entries.map(([key, title]) => {
    const value = c[key]
    const binding = `${path}.${key}`
    if (key === 'walkMinutes') {
      return label(title, `<span class="range"><input ${encodePath(binding)} type="range" min="0" max="120" step="1" value="${value}"><output><span class="range-value">${value}</span><span class="range-unit">분</span></output></span>`)
    }
    if (isLab) return label(title, select(CONDITION_OPTIONS[key], value, encodePath(binding)))
    return `<fieldset><legend>${title}</legend><div class="chips">${CONDITION_OPTIONS[key].map(option =>
      `<label><input type="radio" name="${key}" ${encodePath(binding)} value="${option}"${value === option ? ' checked' : ''}><span>${option}</span></label>`
    ).join('')}</div></fieldset>`
  }).join('')
}

function briefPage() {
  const scenario = scenarioForProject(current())
  return headings('brief', '의뢰를 선택하고 디자인 문제를 정의하다', scenario.question) + scenarioCards() +
    `<div class="split brief-layout section-gap"><aside class="client"><p class="eyebrow">CLIENT BRIEF · ${scenario.english}</p>
    <h2>${scenario.korean}</h2><blockquote>“${scenario.quote}”</blockquote>
    <dl><dt>핵심 조건</dt><dd>${scenario.requirements.join(' · ')}</dd><dt>탐구 질문</dt><dd>${scenario.question}</dd></dl></aside>
    ${card('의뢰 조건 분석', `<p>의뢰에 중요한 조건을 직접 선택하고, 해결할 디자인 문제를 한 문장으로 정리하세요.</p>
    <div class="field-grid">${fields('learner', { code: '학습자 코드', alias: '별명' }, 'text')}</div><p class="muted">${managed ? '담당 교사가 발급한 계정입니다.' : '실명 대신 코드 또는 별명을 사용하세요.'}</p>
    <div class="editor">${choiceField('brief.impression', '핵심 요구 조건 · 복수 선택', requirementOptions, { multiple: true, maximum: 3, other: true })}
    ${choiceField('brief.presentation', '가장 중요한 디자인 우선순위', priorityOptions)}
    ${choiceField('brief.problem', '주요 제약 조건 · 복수 선택', constraintOptions, { multiple: true, other: true })}
    ${choiceField('brief.movement', '우선 확인할 의복 요소', ['보폭과 하의 길이', '어깨·소매 여유량', '휴대 방식과 수납', '소재와 체온 조절', '전체 실루엣과 비례'])}
    ${field('brief.designProblem', '내가 해결할 디자인 문제 · 한 줄', 'text', '예: 단정한 인상을 유지하면서 장시간 이동하기 편한 재킷을 설계한다.')}</div>
    <p class="field-help">예시는 작성 방향만 보여 주며 답안으로 저장되지 않습니다.</p>${button('의뢰 분석 저장', 'save-brief', 'primary')}`)}</div>`
}

function firstPage() {
  const image = imageSlot(current().firstFit.imageId, '첫 코디 스케치')
  return headings('first-fit', '나의 첫 번째 코디', '조건을 바꾸기 전에 내 선택과 예상 근거를 남깁니다.') +
    `<div class="split">${card('최초 디자인', `<p>의복 구성과 실루엣을 선택한 뒤 디자인 우선순위를 정하세요.</p><div class="field-grid">${Object.entries(garmentOptions).map(([key, options]) => selectField(`firstFit.${key}`, slots[key], options)).join('')}
    ${choiceField('firstFit.silhouette', '실루엣 및 핏', silhouetteOptions)}
    ${field('firstFit.mainColor', '주조색', 'color')}${field('firstFit.accentColor', '강조색', 'color')}</div>
    <div class="style-choice-cards" aria-label="선호 스타일 이미지 카드">${[['classic', '클래식'], ['smart', '스마트 컴포트'], ['creative', '크리에이티브']].map(([tone, name]) => `<article>${sketch(tone)}<strong>${name}</strong></article>`).join('')}</div>
    ${choiceField('firstFit.reason', '디자인 우선순위', priorityOptions)}
    ${label('첫 코디 이미지 · 선택', '<input id="first-image" type="file" accept="image/jpeg,image/png,image/webp">')}
    <p class="muted">손그림, 패션 도식화 또는 CLO 이미지 · JPG, PNG, WebP · 최대 ${managed ? 3 : 5}MB</p>${image}
    ${image ? button('첨부 해제', 'remove-first-image', 'quiet') : ''}`)}
    ${card('사전 예측', `<p class="question">${predictionQuestion}</p>
    ${current().savedPrediction ? '<p class="muted">첫 저장 당시의 예측은 비교 실험과 최종 보드에 보존됩니다.</p>' : ''}
    ${field('firstFit.prediction', '예상 변화 · 짧은 문장', 'text', '예: 하의 길이가 짧아질 것이다.')}${field('firstFit.predictionReason', '예측 근거 · 짧은 문장', 'text', '예: 보폭이 커져도 밑단이 신발에 걸리지 않아야 하기 때문이다.')}
    ${button('사전 예측 저장하기', 'save-first-fit', 'primary')}`, 'prediction')}</div>`
}

function recommendationPage() {
  const p = current()
  const looks = p.recommendationGenerated && canRecommend()
    ? recommendLooks(p.recommendedConditions ?? p.conditions) : []
  return headings('recommendation', '조건에 맞는 세 가지 디자인 가설', '같은 입력에는 같은 결과를 내는 규칙 기반 추천입니다.') +
    `<details class="method"><summary>규칙 기반 추천과 학습 데이터 기반 AI의 차이</summary><p>이 도구는 교실에서 비교할 수 있도록 미리 작성한 ‘조건 → 의복 디테일’ 규칙을 적용합니다. 학습 데이터 기반 AI는 여러 사례에서 패턴을 학습해 새 입력의 결과를 추론합니다. 여기서는 생성형 AI나 실시간 이미지 분석을 사용하지 않습니다.</p></details>
    ${canRecommend() ? card('착용 조건 입력', `<p><strong>디자인 의뢰</strong> · ${escape(scenarioForProject(p).korean)}</p><p class="notice">날씨는 수업용 예시입니다. 실제 기상 관측값을 조회하지 않습니다.</p>
    <div class="condition-editor">${conditionFields('conditions')}</div>
    ${button('나의 코디 추천 확인하기', 'generate', 'primary')}`) : gated}
    ${looks.length ? `<section class="section-gap" aria-label="추천 결과"><p class="notice">추천은 교육용 디자인 가설입니다. 실제 편안함은 소재와 동작, 착용자에 따라 달라지므로 직접 확인하세요.</p>
    <p id="conditions-dirty" class="notice" ${JSON.stringify(p.conditions) === JSON.stringify(p.recommendedConditions) ? 'hidden' : ''}>입력값이 달라졌습니다. 결과에는 마지막으로 추천을 생성한 조건이 적용되어 있습니다.</p>
    <div class="look-grid">${looks.map((look, index) => lookCard(look, button('이 룩을 재설계 기준으로 선택', `use-look:${index}`))).join('')}</div>
    ${card('추천 결과에 대한 나의 판단', `<p>추천을 그대로 따르기보다 유지할 점과 바꿀 점을 구분하세요.</p>
      ${choiceField('review.decision', '추천 결과 동의 정도', [['수용', '동의함'], ['수정', '일부 동의함'], ['보류', '동의하지 않음']].map(([value]) => value))}
      <p class="choice-caption">수용 = 동의함 · 수정 = 일부 동의함 · 보류 = 동의하지 않음</p>
      ${choiceField('review.consideredCondition', '유지하고 싶은 요소 · 복수 선택', labElementOptions, { multiple: true })}
      ${choiceField('review.modifiedDetail', '변경하고 싶은 요소 · 복수 선택', labElementOptions, { multiple: true })}
      ${field('review.decisionReason', '동의하거나 변경하려는 이유 · 한 줄', 'text', '예: 겉옷은 단정하지만 신발은 장시간 이동에 맞게 바꾸고 싶다.')}
      ${button('추천 판단 저장', 'save-recommendation-response', 'primary')}`, 'recommendation-response')}</section>` : ''}`
}

function labResults() {
  const { a, b, comparison: result } = labDraft(current())
  const rows = [...result.rows, ...result.styleRows]
  const changedConditions = result.uncontrolled.map(key => conditionLabels[key]).join(', ')
  const summary = changed => rows.filter(row => row.changed === changed).map(row => row.label).join(', ') || '없음'
  return `${!result.controlled ? `<p class="warning" role="alert">걷는 시간 외 조건이 달라졌습니다(${changedConditions}). 걷는 시간의 효과를 비교하려면 이 조건을 같게 맞추세요.</p>`
    : !result.walkChanged ? '<p class="notice">두 조건의 걷는 시간이 같습니다. 한쪽의 걷는 시간을 변경해 비교하세요.</p>' : '<p class="notice">TPO·날씨·활동·핏·색상은 같고 걷는 시간만 다릅니다.</p>'}
    <div class="lab-result-head"><h2>${result.a.number} · ${result.a.name}</h2><p>같은 룩의 A/B 비교</p></div>
    <dl class="lab-differences"><div class="changed"><dt>변화 요소</dt><dd>${summary(true)}</dd></div><div><dt>유지 요소</dt><dd>${summary(false)}</dd></div></dl>
    ${comparisonTable(rows, `A · ${result.a.number} · ${a.walkMinutes}분`, `B · ${result.b.number} · ${b.walkMinutes}분`)}
    <div class="split reasons">${card('시스템 추천 근거 · A', `<p>${escape(result.a.reason)}</p><p>${escape(result.a.activityNote)}</p>`)}
    ${card('시스템 추천 근거 · B', `<p>${escape(result.b.reason)}</p><p>${escape(result.b.activityNote)}</p>`)}</div>
    ${hemComparison(result)}
    <p class="muted">교육용 비교 규칙입니다. 실제 착용에서 밑단 간섭과 보폭을 확인하세요.</p>`
}

function labPage() {
  const project = current()
  const { lab } = project
  const prediction = project.savedPrediction ?? project.firstFit
  const commonLabels = Object.fromEntries(Object.entries(conditionLabels).filter(([key]) => key !== 'walkMinutes'))
  return headings('lab', 'A/B 조건 비교 실험실', '같은 순번의 룩을 비교하면서 달라진 디테일과 유지된 디테일을 찾아보세요.') +
    (canRecommend() ? `<div class="lab-tools card">
      ${label('실험 변수', '<select aria-label="실험 변수"><option>걷는 시간</option></select>')}
      ${label('비교할 동일 룩', select(lookChoices, lab.selectedLook, encodePath('lab.selectedLook')))}
      ${button('기본 실험 10분 / 60분', 'reset-lab', 'primary')}
      ${button('조건 A를 B로 복제', 'copy-a')}
      <label class="check"><input type="checkbox" data-path="lab.unlocked"${lab.unlocked ? ' checked' : ''}> 다른 변수를 편집하는 확장 실험</label></div>
      ${lab.unlocked ? '<p class="notice">확장 실험 · 기본 모드로 돌아오면 다섯 조건은 수업 기본값을 공유합니다.</p>'
        : card('공통 통제 조건', `<p>두 조건에 아래 다섯 가지를 똑같이 적용합니다. 이 수업 시나리오에서는 걷기가 ${LONG_WALK_MINUTES}분 이상이면 긴 이동 규칙을 적용합니다.</p>${list(labConditions(lab).a, commonLabels)}`, 'lab-common')}
      <div class="split conditions">${card('조건 A', conditionFields('lab.a', true), 'lab-condition condition-a')}${card('조건 B', conditionFields('lab.b', true), 'lab-condition condition-b')}</div>
      ${card('학생의 사전 예측 · 첫 저장', list(prediction, { prediction: '예상 변화', predictionReason: '예측 이유' }), 'section-gap lab-prediction')}
      <section id="lab-results" class="section-gap">${labResults()}</section>
      <p class="muted section-gap">조건이나 룩을 바꿨다면 기존 메모와 지금 비교한 결과가 맞는지 확인한 뒤 저장하세요.</p>
      <div class="split section-gap">
        ${card('학생의 실제 관찰', `<p>화면에 실제로 표시된 요소만 선택하세요.</p>
          ${choiceField('lab.changedDetail', '변화한 요소 · 복수 선택', [...labElementOptions, '변화 없음'], { multiple: true })}
          ${choiceField('lab.maintainedDetail', '유지된 요소 · 복수 선택', labElementOptions, { multiple: true })}
          ${field('lab.observation', '관찰한 핵심 변화 · 한 줄', 'text', '예: B에서 하의 길이와 신발이 바뀌고 겉옷은 유지되었다.')}`)}
        ${card('학생의 개인 해석', `<p>어느 결과가 더 적합한지 판단하고 그 근거를 설명하세요.</p>
          ${choiceField('lab.expectedEffect', '의뢰에 더 적합한 결과', ['A가 적합', 'B가 적합', '판단 보류'])}
          ${field('lab.interpretation', '실험 결과 해석 · 한 줄', 'text', '예: 이동 시간이 길어지면 밑단 간섭을 줄이는 선택이 중요해진다.')}
          ${field('lab.needsTest', '실제 착용으로 확인할 점 · 한 줄', 'text', '예: 계단에서 밑단이 신발에 닿는지 확인한다.')}`)}
      </div>
      <div class="actions section-gap">${button('비교 기록 저장', 'save-lab', 'primary')}</div>
      ${card('비교 이력 다시 보기', historyView(lab.history), 'section-gap')}` : gated)
}

function library(project) {
  const { works } = project.studio
  if (!works.length) return `<div class="library-empty">
    <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M20 17a4 4 0 1 1 4 4v4M24 25l-16 9a2 2 0 0 0 1 4h30a2 2 0 0 0 1-4l-16-9Z"/></svg>
    <strong>등록한 작품이 없습니다</strong><p>기존 CLO 렌더, 패션 일러스트·도식화, 손그림 또는 직접 제작한 의상 사진을 등록하세요.</p></div>`
  return `<p class="library-count">${works.length}개 작품</p><div class="library">${works.map(work => `<article class="work-card">
    <div class="work-media">${imageSlot(work.imageId, work.title)}</div>
    <div class="work-body"><p class="work-type">${escape(work.type)}</p><h3>${escape(work.title)}</h3>
    ${list(work, { color: '색상', silhouette: '실루엣', feature: '디자인 특징', tpo: '적합 TPO' })}
    <div class="work-actions">${button('작품 정보 수정', `edit-work:${escape(work.id)}`, 'quiet')}
    ${button('라이브러리에서 제거', `remove-work:${escape(work.id)}`, 'quiet')}</div></div>
  </article>`).join('')}</div>`
}

function compatibleWork(studio) {
  return studio.works.filter(work => work.type === slots[studio.replacementSlot] || (studio.replacementSlot === 'top' && work.type === '원피스'))
}

function replacementOptions() {
  const { studio } = current()
  return select([['', '작품을 선택하세요'], ...compatibleWork(studio).map(work => [work.id, work.title])], studio.selectedWorkId, encodePath('studio.selectedWorkId'))
}

function workForm(work = {}) {
  return `<form id="work-form" data-id="${escape(work.id)}">
    <div class="field-grid">${label('작품명', `<input name="title" required maxlength="80" value="${escape(work.title)}">`)}
    ${label('품목 유형', select([...Object.values(slots), '원피스'], work.type, 'name="type"'))}
    ${label('색상', `<input name="color" maxlength="80" value="${escape(work.color)}">`)}
    ${label('실루엣', `<input name="silhouette" maxlength="80" value="${escape(work.silhouette)}">`)}</div>
    ${label('디자인 특징', `<textarea name="feature" rows="2" maxlength="300">${escape(work.feature)}</textarea>`)}
    ${label('적합하다고 생각하는 TPO', `<input name="tpo" maxlength="120" value="${escape(work.tpo)}">`)}
    ${label(work.id ? '작품 이미지 교체 · 선택' : '작품 이미지', `<input type="file" name="image" accept="image/jpeg,image/png,image/webp"${work.id ? '' : ' required'}>`)}
    <p class="muted">JPG, PNG, WebP · 최대 ${managed ? 3 : 5}MB</p>
    <label class="check"><input type="checkbox" name="permission" required${work.permission ? ' checked' : ''}> 내가 제작했거나 수업에서 사용할 허락을 받았습니다.</label>
    <button class="button primary" type="submit">${work.id ? '작품 정보 저장' : '작품 등록'}</button>
    ${work.id ? button('수정 취소', 'cancel-edit', 'quiet') : ''}
  </form>`
}

function studioPage() {
  const p = current()
  const base = canRecommend() ? recommendationBase(p) : null
  return headings('studio', '자작 의상으로 코디를 재설계하다', '기존 자작 작품을 활용하여 추천 코디의 품목을 바꾸고, 유지한 선택도 설명하세요.') +
    `<div class="split studio-inventory">${card('나의 작품 등록', workForm(), 'studio-upload')}${card('작품 라이브러리', library(p), 'studio-library')}</div>
    <section class="section-gap"><h2>디자인 재설계 보드</h2><p class="notice">품목 카드 배치 및 교체 활동입니다. 가상 착용이나 AI 이미지 합성은 제공하지 않습니다.</p>
    ${!base ? '<p><a href="#recommendation">조건을 입력하고 기준 추천 생성하기</a></p>' : `<div class="card replace">
    ${label('기준 룩', select(lookChoices, p.studio.selectedLook, encodePath('studio.selectedLook')))}
    ${label('교체할 품목', select(Object.entries(slots), p.studio.replacementSlot, encodePath('studio.replacementSlot')))}
    ${label('사용할 작품', `<span id="replacement-options">${replacementOptions()}</span>`)}
    <div class="actions">${button('선택한 품목 교체', 'replace', 'primary')}${button('선택 품목 복원', 'restore-slot', 'quiet')}</div>
    <p class="muted">원피스는 상의 카드에 배치할 수 있습니다. 하의 카드는 그대로 남으며 레이어링 판단은 학생이 기록합니다.</p></div>`}
    <div id="outfits">${outfitComparison(p, base)}</div></section>
    ${card('재설계 기록', `<p>전공 용어를 선택하고, 의뢰와 연결되는 핵심 근거만 짧게 작성하세요.</p><div class="field-grid">
    ${choiceField('studio.replacedItem', '재설계한 의복 종류', Object.values(slots))}
    ${choiceField('studio.maintainedReason', '유지한 추천 품목 · 복수 선택', Object.values(slots), { multiple: true })}
    ${choiceField('studio.silhouetteChange', '실루엣', silhouetteOptions)}
    ${choiceField('studio.colorChange', '배색', ['뉴트럴', '모노톤', '유사색', '대비색', '포인트 컬러'])}
    ${choiceField('studio.proportionChange', '디자인 변경 요소', ['어깨 여유량', '소매 여유량', '절개선', '포켓', '여밈', '의복 길이'], { multiple: true })}
    ${field('studio.replaceReason', '교체·변경한 이유 · 한 줄', 'text', '예: 활동성을 높이기 위해 소매 여유량이 있는 재킷으로 교체했다.')}
    ${field('studio.clientConnection', '의뢰 조건과 연결되는 최종 근거 · 한 줄', 'text', '예: 단정한 H라인은 유지하고 포켓을 더해 실용성을 높였다.')}
    ${field('studio.mainColor', '주조색', 'color')}${field('studio.accentColor', '강조색', 'color')}</div>
    <div id="studio-colors">${palette(p.studio.mainColor, p.studio.accentColor)}</div>
    ${label('수정 후 도식화 이미지 · 단계 완료에 필요', '<input id="redesign-image" type="file" accept="image/jpeg,image/png,image/webp">')}
    ${p.studio.imageId ? button('수정 후 이미지 첨부 해제', 'remove-redesign-image', 'quiet') : ''}
    ${button('재설계 기록 저장', 'save-studio', 'primary')}`, 'section-gap')}`
}

function reviewPage() {
  const decision = current().review.decision
  return headings('review', '검토하고, 설명하고, 성찰하다', '추천을 검토한 뒤 내가 선택한 근거를 작성하고 동료의 의견을 살펴보세요.') +
    `<div class="split">${card('추천에 대한 나의 판단', `<fieldset><legend>추천 결과의 수용·수정·거부</legend><div class="chips">${[['수용', '수용'], ['수정', '수정'], ['보류', '거부·보류']].map(([value, text]) => `
      <label><input type="radio" name="decision" data-path="review.decision" value="${value}"${decision === value ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>
      ${choiceField('review.consideredCondition', '자기평가 체크리스트 · 유지할 요소', labElementOptions, { multiple: true })}
      ${choiceField('review.expectedEffect', '디자인 목표 달성 정도', ['충분히 달성', '대체로 달성', '일부 달성', '추가 개선 필요'])}
      ${choiceField('review.needsTest', '추가 개선이 필요한 요소 · 복수 선택', ['실루엣', '핏', '소재', '배색', '디테일', '활동성', 'TPO'], { multiple: true })}
      ${field('review.decisionReason', '최종 판단 이유 · 한 줄', 'text', '예: 추천의 단정한 실루엣은 수용하고 신발은 활동성을 위해 수정했다.')}
      <div class="method"><h3>근거 설명 문장 틀</h3><p>나는 [조건]을 고려하여 [디테일]을 수정하였다. 이를 통해 [효과]를 기대한다. 하지만 [확인할 부분]은 실제 착용을 통해 추가로 확인할 필요가 있다.</p></div>`)}
      ${card(demoMode ? '가상 동료 피드백' : '동료 피드백', `${fields('review', { peerGood: peerFields.peerGood, peerConsider: peerFields.peerConsider, peerQuestion: peerFields.peerQuestion })}
        ${label(peerFields.applyFeedback, select([['', '선택하세요'], '반영', '일부 반영', '미반영'], current().review.applyFeedback, encodePath('review.applyFeedback')))}
        ${field('review.feedbackReason', peerFields.feedbackReason, 'textarea')}`)}</div>
    <div class="split section-gap">${card('60초 발표 준비', `<p>내가 기록한 내용을 보고 발표 문장을 정리하세요.</p>
    <dl id="presentation-outline" class="facts">${presentationNotes()}</dl>
    ${field('review.pitch', '발표에 사용할 핵심 문장', 'textarea')}`)}
    ${card('최종 디자인 성찰', `${field('review.finalReflection', '추천을 어떻게 검토했고, 다음 디자인에서 무엇을 확인하고 싶은가요?', 'textarea')}
    ${button('판단과 피드백 저장', 'save-review', 'primary')}`)}</div>`
}

function presentationNotes() {
  return presentationOutline(current()).map(([title, value]) => `<div><dt>${title}</dt><dd>${display(value)}</dd></div>`).join('')
}

function boardPage() {
  const missing = finalBoardGaps(current())
  return headings('board', '개인 스타일 제안 보드', '학습 단계에서 기록을 수정하면 미리보기에 반영됩니다.') +
    `<div class="actions board-actions">${button(demoMode ? '데모 보드 임시 저장' : '학습 결과 저장', 'save-board', 'primary')}
    ${managed && editable() ? button(detail.project.submissionVersion ? '피드백 반영 후 재제출하기' : '최종 제출하기', 'final-submit', 'primary') : ''}
    ${button('인쇄 · PDF 저장', 'print')}${button(demoMode ? '데모 다시 시작' : '새로운 프로젝트 시작', 'new-project', 'quiet')}</div>
    ${missing.length ? `<details id="board-checklist" open><summary>최종 제출 전 확인할 항목 · ${missing.length}개</summary><ul>${missing.map(([stage, name]) => `<li><a href="#${stage}">${name}</a></li>`).join('')}</ul><p>작업 중인 내용도 초안으로 저장하거나 인쇄할 수 있습니다.</p></details>` : ''}
    <details><summary>보드 내용 수정하기</summary><div class="actions">${routes.slice(1, 7).map(([id, , title]) => `<a class="button" href="#${id}">${title}</a>`).join('')}</div></details>
    ${styleBoard(current(), { demo: demoMode })}`
}

function reviewedProject() {
  return teacherId ? workspace.archived.find(project => project.id === teacherId) ?? current() : current()
}

function teacherPage() {
  const heading = headings('teacher', '디자인 사고 과정 확인', '교사는 학생이 추천을 검토하고 수정한 근거를 직접 평가합니다.')
  if (!canReviewLocal()) {
    const accessMessage = {
      pending: '로그인 상태를 확인하고 있습니다.',
      guest: '교사 확인 화면을 열려면 상단에서 등록된 Google 관리자 계정으로 로그인하세요.',
      student: '현재 Google 계정은 이 수업의 관리자 UID 목록에 없습니다.',
      unavailable: 'Firebase 로그인 상태를 확인하지 못했습니다. 연결을 확인한 뒤 새로고침해 주세요.',
    }
    return heading + `<p class="notice" role="status">${accessMessage[accountRole]}</p>`
  }
  const p = reviewedProject()
  const records = [['', '현재 작업'], ...workspace.archived.map(item => [item.id, `${item.learner.code || item.learner.alias || '학습자 미기록'} · ${new Date(item.updatedAt).toLocaleString('ko-KR')}`])]
  return heading +
    `<p class="notice">오늘의 핏 기록은 현재 브라우저 프로필에 저장됩니다. 다른 기기나 계정과 동기화되지 않습니다.${accountRole === 'local' ? ' 로컬 데모에서는 같은 프로필을 사용하는 사람이 열람할 수 있습니다.' : ''}</p>
    ${accountRole === 'admin' ? '<p><a class="button" href="./teacherMonitor.html">기존 마음돌보기 기록 열기</a></p>' : ''}
    <div class="card lab-tools">${label('열람할 프로젝트', select(records, teacherId, 'id="teacher-record"'))}
    ${teacherId ? button('선택 기록을 작업으로 불러오기', 'restore-project') : ''}</div>
    <div class="split section-gap">${card('학습 과정', teacherEvidence(p))}
    ${card('교사 평가와 피드백', `<form id="teacher-form">${Object.entries(rubric).map(([key, title]) => `<fieldset><legend>${title}</legend>
    ${label('교사 판단', select([['', '미평가'], '추가 관찰 필요', '보완 중', '목표 충족'], p.teacher[key].level, `name="${key}.level"`))}
    ${label('근거 중심 피드백', `<textarea name="${key}.feedback" rows="3" maxlength="600">${escape(p.teacher[key].feedback)}</textarea>`)}</fieldset>`).join('')}
    <button class="button primary" type="submit">교사 평가 저장</button></form>`)}</div>`
}

const views = {
  home: () => home(current().completedSteps.length > 0, demoMode), brief: briefPage, 'first-fit': firstPage,
  recommendation: recommendationPage, lab: labPage, studio: studioPage, review: reviewPage, board: boardPage, teacher: teacherPage,
}

function message(text) {
  const status = document.querySelector('#status')
  clearTimeout(toastTimer)
  status.textContent = text
  status.classList.add('visible')
  toastTimer = setTimeout(() => status.classList.remove('visible'), 4200)
}

function persist(immediate = false) {
  if (demoSession) return true
  if (managed) {
    if (!saver || !editable()) return false
    saver.enqueue(immediate)
    return true
  }
  try {
    saveWorkspace(workspace)
    return true
  } catch (error) {
    reportSaveError(error)
    return false
  }
}

function reportSaveError(error) {
  message(error instanceof WorkspaceConflict ? error.message : '브라우저 저장 공간 또는 권한을 확인하세요. 입력 내용이 아직 저장되지 않았습니다.')
}

function invalidateBoard(project) {
  if (project.completedSteps.includes('board')) {
    project.completedSteps = project.completedSteps.filter(step => step !== 'board')
    updateProgress()
  }
}

function updateProgress() {
  const p = current()
  const gaps = new Set(finalBoardGaps(p).map(([stage]) => stage))
  const completed = mainSteps.filter(id => p.completedSteps.includes(id) && !gaps.has(id) && (id !== 'board' || !gaps.size)).length
  document.querySelector('#progress').value = completed
  document.querySelector('#percent').textContent = `${Math.round(completed / mainSteps.length * 100)}%`
}

async function hydrateImages(root = content, projectId = detail?.project.id) {
  const forPrint = root.classList.contains('fit-print-root')
  await Promise.all([...root.querySelectorAll('img[data-image]')].map(async img => {
    if (img.src) return
    const { image: id } = img.dataset
    const ownerProject = img.dataset.project || projectId
    const key = managed ? `${ownerProject}:${id}` : id
    const local = managed && isLocalImage(id)
    const unavailable = managed && ((!local && session?.cloudImages === false) || (local && !studentActive()))
    if (unavailable) {
      img.replaceWith(Object.assign(document.createElement('p'), {
        textContent: local ? '학생 브라우저에 보관된 이미지입니다. 학생에게 별도 제출을 요청하세요.' : '학교 서버의 이미지 보관이 꺼져 있습니다.',
      }))
      return
    }
    try {
      if (!assetUrls.has(key)) {
        const result = local ? getImage(localImageKey(ownerProject, id))
          : managed ? lms.request('asset.get', { projectId: ownerProject, fileId: id }) : fetchImage(id)
        const promise = result.then(blob => blob ? {
          blob, url: URL.createObjectURL(blob),
          extension: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[blob.type] ?? 'img',
        } : null)
        assetUrls.set(key, promise)
      }
      const pending = assetUrls.get(key)
      const image = await pending
      if (img.src) return
      if (assetUrls.get(key) !== pending) return
      if (image && img.isConnected) {
        img.src = forPrint ? URL.createObjectURL(image.blob) : image.url
        if (forPrint) img.dataset.printUrl = img.src
        img.hidden = false
        if (managed && !forPrint) {
          const link = Object.assign(document.createElement('a'), {
            className: 'asset-download', href: image.url, download: `오늘의핏-${id.slice(-8)}.${image.extension}`,
            textContent: '이미지 다운로드',
          })
          link.setAttribute('aria-label', `${img.alt} 다운로드`)
          img.after(link)
        }
      } else if (img.isConnected) {
        img.replaceWith(Object.assign(document.createElement('p'), { textContent: '이 브라우저에서 이미지 파일을 찾을 수 없습니다.' }))
      }
    } catch {
      assetUrls.delete(key)
      if (img.isConnected) img.replaceWith(Object.assign(document.createElement('p'), { textContent: '이미지를 불러오지 못했습니다.' }))
    }
  }))
}

function renderAccount() {
  if (!managed) return
  const isStudent = studentActive()
  document.querySelector('#lms-guest').hidden = Boolean(session)
  document.querySelector('#lms-member').hidden = !session
  document.querySelector('#lms-identity').textContent = isStudent
    ? [session.studentCode, session.alias].filter(Boolean).join(' · ') : session ? '담당 교사' : ''
  const record = document.querySelector('#lms-record')
  record.href = isStudent ? '#my-record' : '#teacher'
  record.textContent = isStudent ? '나의 학습 기록' : '학습 관리'
  const feedback = document.querySelector('#lms-feedback')
  feedback.hidden = !isStudent
  const unread = detail?.feedback.filter(item => !item.readAt).length ?? 0
  feedback.textContent = `선생님의 피드백${unread ? ` (${unread})` : ''}`
  document.querySelector('.rail .progress').hidden = session?.role === 'teacher'
  updateCloudStatus()
}

function updateCloudStatus(uploadText = '') {
  const status = document.querySelector('#cloud-status')
  status.hidden = !studentActive()
  if (status.hidden) return
  const saveText = {
    idle: lastSaved ? `마지막 저장 ${lastSaved}` : '서버 학습 기록을 불러왔습니다.',
    pending: '저장 대기 중…', saving: '저장 중…',
    saved: `모든 변경사항이 저장되었습니다. 마지막 저장 ${lastSaved}`,
    conflict: '다른 기기에서 기록이 변경되었습니다. 현재 입력을 확인하고 서버 기록을 다시 불러오세요.',
    error: '저장에 실패했습니다. 다시 시도해 주세요.',
  }[saveState]
  document.querySelector('#cloud-message').textContent = [
    statusName(detail.project.status), uploadText || (navigator.onLine ? saveText : '인터넷 연결이 끊어졌습니다. 연결 후 다시 저장해 주세요.'),
  ].join(' · ')
  document.querySelector('#cloud-retry').hidden = saveState !== 'error'
  document.querySelector('#cloud-refresh').hidden = saveState !== 'conflict'
}

function renderManaged() {
  if (route === 'home') return false
  if (route === 'teacher' && session?.role === 'teacher') {
    content.innerHTML = headings('teacher', '교사용 학습 관리', '담당 학급의 설계 과정과 제출을 확인합니다.') + '<div id="lms-view" class="lms-teacher"></div>'
    mountTeacher(content.querySelector('#lms-view'), { api: lms.request, image: hydrateImages, notice: message })
    return true
  }
  if (route === 'teacher' && studentActive()) {
    content.innerHTML = card('교사 전용', '<p>승인된 담당 교사 계정으로 접속해 주세요.</p><a href="#my-record">나의 학습 기록</a>')
    return true
  }
  if (session?.role === 'teacher') {
    content.innerHTML = card('교사 계정', '<p>담당 학생의 기록과 보드는 학습 관리에서 확인할 수 있습니다.</p><a href="#teacher">학습 관리 열기</a>')
    return true
  }
  if (!studentActive() || route === 'student-login') {
    content.innerHTML = studentActive()
      ? card('학생 계정', '<p>로그인되었습니다.</p><a href="#my-record">나의 학습 기록</a>')
      : loginPanel({ state: lmsState, teacher: route === 'teacher', retry: retrySession })
    const alert = content.querySelector('#lms-login-error')
    if (alert) alert.textContent = loginError
    return true
  }
  if (['my-record', 'feedback'].includes(route)) {
    content.innerHTML = `<h1>${route === 'feedback' ? '선생님의 피드백' : '나의 학습 기록'}</h1>${route === 'feedback' && session.cloudImages === false ? localImageNotice : ''}<div id="lms-view" data-kind="${route === 'my-record' ? 'records' : 'feedback'}"></div>`
    mountStudent(content.querySelector('#lms-view'), {
      detail, api: lms.request, openProject, refresh: refreshFeedback, upload: storeImage, image: hydrateImages, notice: message,
    })
    return true
  }
  return false
}

function render() {
  renderAccount()
  if (managed && renderManaged()) { updateProgress(); return }
  content.innerHTML = views[route]()
  if (managed && studentActive() && mainSteps.includes(route)) {
    if (session.cloudImages === false && ['first-fit', 'studio', 'board'].includes(route)) {
      content.querySelector('.page-head')?.insertAdjacentHTML('afterend', localImageNotice)
    }
    const guidance = projectStatusGuidance[detail.project.status]
    if (guidance) content.querySelector('.page-head')?.insertAdjacentHTML('afterend',
      `<p class="notice project-status-notice"><strong>${statusName(detail.project.status)}</strong> · ${guidance}${['revision_requested', 'completed'].includes(detail.project.status) ? ' <a href="#feedback">피드백과 평가 확인</a>' : ''}</p>`)
    if (!editable()) {
      content.querySelectorAll('input, textarea, select, form button, [data-action]').forEach(element => {
        if (!['print', 'new-project'].includes(element.dataset.action)) element.disabled = true
      })
    }
  }
  if (demoMode) {
    const heading = content.querySelector('.page-head, .hero')
    heading?.insertAdjacentHTML('afterend', `<p class="demo-task"><strong>체험 안내</strong> ${demoHints[route]}</p>`)
  }
  updateProgress()
  void hydrateImages()
}

function setRoute() {
  const hash = location.hash.slice(1)
  if (hash === 'content') return
  route = appRoutes.some(([id]) => id === hash) || managed && ['student-login', 'my-record', 'feedback'].includes(hash) ? hash : demoMode ? 'brief' : 'home'
  if (editable() && mainSteps.includes(route) && current().lastRoute !== route) {
    current().lastRoute = route
    persist(true)
  } else if (managed && saver?.dirty) {
    void saver.flush().catch(() => {})
  }
  navigation.innerHTML = appRoutes.map(([id, name, title], i) => `<a href="#${id}"${id === route ? ' aria-current="page"' : ''}><small>${String(i + 1).padStart(2, '0')}</small><span>${name}<em>${title}</em></span></a>`).join('')
  const index = appRoutes.findIndex(([id]) => id === route)
  const currentStep = document.querySelector('#current-step')
  if (currentStep) currentStep.textContent = index >= 0 ? `${appRoutes[index][1]} · ${appRoutes[index][2]}` : 'TODAY’S FIT'
  const link = (step, title) => step ? `<a class="button" href="#${step[0]}">${title} <span>${step[2]}</span></a>` : ''
  document.querySelector('#steps').innerHTML = index < 0 ? '' : link(appRoutes[index - 1], '이전 단계') + link(appRoutes[index + 1], '다음 단계')
  content.dataset.route = route
  render()
  document.querySelector('#menu').setAttribute('aria-expanded', 'false')
  navigation.classList.remove('expanded')
  window.scrollTo(0, 0)
  content.focus({ preventScroll: true })
}

function complete(step, success) {
  const p = current()
  const previousSteps = p.completedSteps
  if (!previousSteps.includes(step)) p.completedSteps = [...previousSteps, step]
  const saved = persist(true)
  if (!saved) p.completedSteps = previousSteps
  updateProgress()
  if (saved && success && !managed) message(success)
  return saved
}

function requireFields(project, paths, errors) {
  for (const [index, path] of paths.entries()) {
    if (String(pick(project, path) ?? '').trim()) continue
    message(errors[index] ?? '저장 전에 표시된 항목을 작성하세요.')
    const control = content.querySelector(`[data-path="${path}"], [data-multi-path="${path}"]`)
    control?.focus()
    return false
  }
  return true
}

function updateBound(element) {
  const path = element.dataset.path
  if (!path || !editable() || submitting || managed && path.startsWith('learner.') || (element.type === 'radio' && !element.checked)) return
  const keys = path.split('.')
  const key = keys.pop()
  const p = current()
  const parent = pick(p, keys.join('.'))
  const value = element.type === 'checkbox' ? element.checked
    : element.type === 'range' || key === 'selectedLook' ? Number(element.value) : element.value
  if (parent[key] === value) return
  parent[key] = value
  if (keys[0] !== 'lab' && !['studio.replacementSlot', 'studio.selectedWorkId'].includes(path)) {
    invalidateBoard(p)
    updateProgress()
  }
  persist()
  if (element.type === 'range') element.nextElementSibling.querySelector('.range-value').textContent = value
  if (path.startsWith('conditions.')) {
    const notice = document.querySelector('#conditions-dirty')
    if (notice) notice.hidden = JSON.stringify(p.conditions) === JSON.stringify(p.recommendedConditions)
  }
  if (path === 'lab.unlocked') {
    render()
    content.querySelector('[data-path="lab.unlocked"]').focus()
    return
  }
  if ((keys[0] === 'lab' && keys.length === 2) || path === 'lab.selectedLook') {
    document.querySelector('#lab-results').innerHTML = labResults()
  }
  if (['review.decisionReason', 'review.needsTest'].includes(path)) {
    const outline = document.querySelector('#presentation-outline')
    if (outline) outline.innerHTML = presentationNotes()
  }
  if (path === 'studio.replacementSlot') {
    p.studio.selectedWorkId = ''
    document.querySelector('#replacement-options').innerHTML = replacementOptions()
    persist()
  }
  if (['studio.selectedLook', 'studio.mainColor', 'studio.accentColor'].includes(path)) {
    updateOutfits()
  }
}

function updateMultiBound(element) {
  const path = element.dataset.multiPath
  if (!path || !editable() || submitting) return
  const keys = path.split('.')
  const key = keys.pop()
  const parent = pick(current(), keys.join('.'))
  const group = element.closest('fieldset')
  const checked = [...group.querySelectorAll('[data-multi-path]:checked')]
  const maximum = Number(group.dataset.choiceLimit)
  if (maximum && checked.length > maximum) {
    element.checked = false
    message(`최대 ${maximum}개까지 선택할 수 있습니다.`)
    return
  }
  const none = checked.find(input => input.value === '변화 없음')
  if (none && checked.length > 1) {
    for (const input of checked) {
      if (element === none ? input !== none : input === none) input.checked = false
    }
  }
  const other = group.querySelector('[data-choice-other]')
  if (other) other.value = ''
  const value = checked.filter(input => input.checked).map(input => input.value).join(' · ')
  if (parent[key] === value) return
  parent[key] = value
  if (keys[0] !== 'lab') {
    invalidateBoard(current())
    updateProgress()
  }
  persist()
}

function updateOtherBound(element) {
  const path = element.dataset.choiceOther
  if (!path || !editable() || submitting) return
  const [section, key] = path.split('.')
  const project = current()
  for (const input of element.closest('fieldset').querySelectorAll('[data-multi-path]')) input.checked = false
  project[section][key] = element.value
  invalidateBoard(project)
  updateProgress()
  persist()
}

function updateOutfits() {
  const p = current()
  document.querySelector('#outfits').innerHTML = outfitComparison(p, canRecommend() ? recommendationBase(p) : null)
  document.querySelector('#studio-colors').innerHTML = palette(p.studio.mainColor, p.studio.accentColor)
  void hydrateImages()
}

function clearImageCache() {
  for (const result of assetUrls.values()) {
    void result.then(image => {
      if (image) setTimeout(() => URL.revokeObjectURL(image.url), 1000)
    }).catch(() => {})
  }
  assetUrls.clear()
}

async function storeImage(file) {
  if (!editable()) throw new Error('수정 권한이 있는 학습 프로젝트에서 이미지를 올릴 수 있습니다.')
  const project = detail?.project.id
  const ownerEpoch = authEpoch
  if (managed && file.size > 3 * 1024 * 1024) throw new Error('이미지는 파일당 3MB까지 등록할 수 있습니다.')
  const error = validateImage(file)
  if (error) throw new Error(error)
  if (!await imageSignatureMatches(file)) throw new Error('파일 내용이 이미지 형식과 일치하지 않습니다.')
  const url = URL.createObjectURL(file)
  try {
    const preview = new Image()
    preview.src = url
    await preview.decode()
    if (!preview.naturalWidth) throw new Error('invalid image')
  } catch {
    throw new Error('올바른 이미지 파일인지 확인해 주세요.')
  } finally {
    URL.revokeObjectURL(url)
  }
  const id = createId()
  if (managed) {
    if (ownerEpoch !== authEpoch || detail?.project.id !== project || !editable()) throw new Error('현재 프로젝트에서 이미지를 다시 선택하세요.')
    if (session.cloudImages !== false) {
      try {
        const result = await lms.upload({ projectId: project, fileId: id }, file, percent => {
          if (ownerEpoch === authEpoch && detail?.project.id === project) updateCloudStatus(`이미지 업로드 ${percent}%`)
        })
        return result.imageId
      } catch (error) {
        if (![501, 503].includes(error.status)) throw error
      } finally {
        if (ownerEpoch === authEpoch && detail?.project.id === project) updateCloudStatus()
      }
    }
    if (ownerEpoch !== authEpoch || detail?.project.id !== project || !editable()) throw new Error('현재 프로젝트에서 이미지를 다시 선택하세요.')
    const localId = 'local-' + id
    await putImage(localImageKey(project, localId), file)
    message('이미지를 이 브라우저에 보관했습니다. 교사에게는 파일을 별도로 제출하세요.')
    return localId
  }
  await saveImage(id, file)
  return id
}

function clearUnusedImage(fileId) {
  if (!managed || !fileId || isLocalImage(fileId) || session?.cloudImages === false || !studentActive()) return
  const queue = saver
  const projectId = detail.project.id
  void queue.flush().then(async () => {
    if (queue !== saver) return
    const result = await lms.request('asset.remove', { projectId, fileId })
    if (!result.removed) return
    const key = `${projectId}:${fileId}`
    void assetUrls.get(key)?.then(image => { if (image) URL.revokeObjectURL(image.url) }).catch(() => {})
    assetUrls.delete(key)
  }).catch(() => { if (queue === saver && saveState === 'saved') message('작품 기록은 저장되었으나 이미지 파일을 정리하지 못했습니다.') })
}

const actions = {
  continue: () => {
    if (managed && studentActive()) { void openProject(detail.project.id).catch(error => message(error.message)); return }
    location.hash = current().lastRoute || 'brief'
  },
  guide: () => {
    const guide = document.querySelector('#course-guide')
    guide?.focus({ preventScroll: true })
    guide?.scrollIntoView()
  },
  'select-scenario': (p, id) => {
    const next = scenarioById(id)
    const previous = scenarioForProject(p)
    if (next.id === previous.id) return message('현재 선택한 의뢰 시나리오입니다.')
    const hasDownstreamWork = p.recommendationGenerated || p.completedSteps.some(step => ['recommendation', 'lab', 'studio', 'review', 'board'].includes(step))
    if (hasDownstreamWork && !window.confirm(`시나리오를 “${next.korean}”로 변경할까요?\n\n기존 답안·실험 이력·이미지는 삭제하지 않습니다. 다만 추천 이후 단계의 완료 표시가 해제되고, 새 조건으로 추천과 A/B 실험을 다시 확인해야 합니다.`)) return
    p.conditions = scenarioConditions(next.id)
    p.recommendedConditions = null
    p.recommendationGenerated = false
    const reset = defaultLabConditions(p.conditions)
    p.lab.a = reset.a
    p.lab.b = reset.b
    p.lab.unlocked = false
    p.completedSteps = p.completedSteps.filter(step => !['recommendation', 'lab', 'studio', 'review', 'board'].includes(step))
    if (persist(true)) {
      render()
      content.querySelector(`[data-action="select-scenario:${next.id}"]`)?.focus()
      message(`${next.korean} 의뢰를 적용했습니다. 기존 학습 기록은 보존되며 추천부터 다시 확인합니다.`)
    }
  },
  'save-brief': p => {
    if (!p.learner.code.trim() && !p.learner.alias.trim()) return message('코드 또는 별명을 입력해 주세요.')
    if (requireFields(p, Object.keys(briefFields).map(key => `brief.${key}`), [])) complete('brief', '의뢰 분석을 저장했습니다.')
  },
  'save-recommendation-response': p => {
    if (requireFields(p, ['review.decision', 'review.consideredCondition', 'review.modifiedDetail', 'review.decisionReason'],
      ['추천 결과에 대한 동의 정도를 선택하세요.', '유지하고 싶은 요소를 선택하세요.', '변경하고 싶은 요소를 선택하세요.', '판단 이유를 한 줄로 작성하세요.'])) {
      persist(true)
      message('추천 결과에 대한 판단을 저장했습니다.')
    }
  },
  'save-first-fit': p => {
    if (!requireFields(p, Object.keys(firstDesignFields).map(key => `firstFit.${key}`), [])) return
    if (!requireFields(p, ['firstFit.prediction', 'firstFit.predictionReason'], ['예상 변화를 작성하세요.', '예측 이유를 작성하세요.'])) return
    const previous = p.savedPrediction
    p.savedPrediction ??= { prediction: p.firstFit.prediction, predictionReason: p.firstFit.predictionReason }
    if (!complete('first-fit', '사전 예측을 저장했습니다. 다음 단계에서 추천을 확인하세요.')) {
      p.savedPrediction = previous
      return
    }
    render()
    content.querySelector('[data-action="save-first-fit"]').focus()
  },
  'remove-first-image': p => {
    const old = p.firstFit.imageId
    p.firstFit.imageId = ''
    invalidateBoard(p)
    if (persist(true)) { render(); clearUnusedImage(old) }
  },
  'remove-redesign-image': p => {
    const old = p.studio.imageId
    p.studio.imageId = ''
    invalidateBoard(p)
    if (persist(true)) { render(); clearUnusedImage(old) }
  },
  generate: p => {
    if (!canRecommend()) return
    const changed = !p.recommendationGenerated || Object.keys(p.conditions)
      .some(key => p.conditions[key] !== p.recommendedConditions?.[key])
    p.recommendationGenerated = true
    p.recommendedConditions = { ...p.conditions }
    if (changed) {
      Object.assign(p.lab, defaultLabConditions(p.conditions), { unlocked: false })
      p.completedSteps = p.completedSteps.filter(step => !['lab', 'studio', 'review', 'board'].includes(step))
    }
    complete('recommendation', '세 가지 코디를 생성했습니다.')
    render()
    content.querySelector('.look-grid')?.scrollIntoView({ block: 'start' })
  },
  'use-look': (p, index) => {
    p.studio.selectedLook = Number(index)
    invalidateBoard(p)
    if (persist()) location.hash = 'studio'
  },
  'reset-lab': p => {
    const { a, b } = defaultLabConditions(p.conditions)
    p.lab.a = a
    p.lab.b = b
    p.lab.unlocked = false
    if (persist()) {
      render()
      content.querySelector('[data-action="reset-lab"]').focus()
      message('공통 통제 조건과 걷기 10분 / 60분을 적용했습니다.')
    }
  },
  'copy-a': p => {
    const { a } = labConditions(p.lab)
    if (p.lab.unlocked) p.lab.b = { ...a }
    else p.lab.b.walkMinutes = a.walkMinutes
    invalidateBoard(p)
    if (persist()) {
      render()
      content.querySelector('[data-action="copy-a"]').focus()
      message('A의 모든 값을 B에 복제했습니다. B의 걷는 시간을 조절하세요.')
    }
  },
  'save-lab': p => {
    if (!requireFields(p, Object.keys(labFields).map(key => `lab.${key}`), [])) return
    const entry = saveLabSnapshot(p)
    p.lab.history ??= []
    const previousHistory = [...p.lab.history]
    p.lab.history.unshift(entry)
    if (managed) p.lab.history.length = Math.min(p.lab.history.length, 30)
    const controlled = isControlledExperiment(entry.comparison) && matchesLabScenario(p, entry)
    const previousSteps = p.completedSteps
    if (controlled) invalidateBoard(p)
    const saved = controlled ? complete('lab', '통제 실험의 조건, 추천 근거와 학생 기록을 저장했습니다.') : persist(true)
    if (!saved) {
      p.lab.history = previousHistory
      p.completedSteps = previousSteps
      updateProgress()
      return
    }
    if (!controlled) message(managed ? '최종 보드에는 걷는 시간만 변경한 실험을 사용합니다.' : '탐색 기록을 이력에 저장했습니다. 최종 보드에는 걷는 시간만 변경한 실험을 사용합니다.')
    render()
    content.querySelector('[data-action="save-lab"]').focus()
  },
  'edit-work': (p, id) => {
    const work = p.studio.works.find(item => item.id === id)
    if (!work) return
    document.querySelector('#work-form').outerHTML = workForm(work)
    document.querySelector('#work-form input[name="title"]').focus()
  },
  'cancel-edit': () => { document.querySelector('#work-form').outerHTML = workForm() },
  'remove-work': (p, id) => {
    if (!window.confirm('현재 프로젝트의 라이브러리와 교체 보드에서 이 품목 카드를 제거할까요?')) return
    const old = p.studio.works.find(item => item.id === id)?.imageId
    p.studio.works = p.studio.works.filter(item => item.id !== id)
    for (const [slot, work] of Object.entries(p.studio.replacements)) if (work === id) delete p.studio.replacements[slot]
    if (p.studio.selectedWorkId === id) p.studio.selectedWorkId = ''
    invalidateBoard(p)
    if (persist(true)) {
      render()
      clearUnusedImage(old)
      message(managed ? '라이브러리에서 작품 카드를 제거했습니다.' : '카드를 제거했습니다. 이전 저장 보드와 이미지 파일은 보존됩니다.')
    }
  },
  replace: p => {
    const selected = compatibleWork(p.studio).find(work => work.id === p.studio.selectedWorkId)
    if (!selected) return message('선택한 품목에 사용할 작품 카드를 선택하세요.')
    p.studio.replacements[p.studio.replacementSlot] = selected.id
    invalidateBoard(p)
    if (persist()) { updateOutfits(); message('선택한 품목만 자작 작품으로 교체했습니다.') }
  },
  'restore-slot': p => {
    delete p.studio.replacements[p.studio.replacementSlot]
    invalidateBoard(p)
    if (persist()) updateOutfits()
  },
  'save-studio': p => {
    if (!Object.keys(p.studio.replacements).length) return message('자작 작품을 한 점 이상 배치하세요.')
    if (!requireFields(p, Object.keys(studioFields).map(key => `studio.${key}`), [])) return
    if (!p.studio.imageId) {
      message('수정 후 도식 이미지를 첨부하세요.')
      content.querySelector('#redesign-image')?.focus()
      return
    }
    complete('studio', '재설계 기록을 저장했습니다.')
  },
  'save-review': p => {
    const required = {
      decision: '수용, 수정, 보류 중 하나를 선택하세요.',
      decisionReason: '선택한 이유를 작성하세요.',
      ...Object.fromEntries(Object.entries(peerFields).map(([key, name]) => [key, '동료 피드백의 ' + name + ' 항목을 확인하세요.'])),
      finalReflection: '최종 디자인 성찰을 작성하세요.',
    }
    if (requireFields(p, Object.keys(required).map(key => 'review.' + key), Object.values(required)))
      complete('review', '추천 판단, 피드백 및 성찰을 저장했습니다.')
  },
  'save-board': p => {
    const ready = finalBoardGaps(p).length === 0
    const completedSteps = p.completedSteps.filter(step => step !== 'board')
    if (ready) completedSteps.push('board')
    try {
      if (managed) {
        p.completedSteps = completedSteps
        persist(true)
        updateProgress()
        return
      }
      if (demoSession) demoSession.saveBoard(completedSteps)
      else archiveActive(workspace, { completedSteps })
      updateProgress()
      const board = document.querySelector('.style-board')
      if (ready) {
        board.classList.remove('celebrate')
        requestAnimationFrame(() => board.classList.add('celebrate'))
      }
      if (demoMode) message(ready ? '데모 보드를 이 탭에 임시 저장했습니다.' : '데모 초안을 임시 저장했습니다. 제출 전 확인할 항목을 살펴보세요.')
      else message(ready ? '최종 보드를 저장했습니다.' : '보드 초안을 저장했습니다. 제출 전 확인할 항목을 살펴보세요.')
    } catch (error) { reportSaveError(error) }
  },
  'final-submit': async p => {
    if (submitting || !editable() || !studentActive()) return
    if (finalBoardGaps(p).length) {
      document.querySelector('#board-checklist')?.scrollIntoView()
      message('보드 체크리스트의 필수 활동을 완료하세요.')
      return
    }
    const projectId = detail.project.id
    const queue = saver
    submitting = true
    const btn = content.querySelector('[data-action="final-submit"]')
    if (btn) btn.disabled = true
    try {
      actions['save-board'](p)
      await queue.flush()
      if (queue !== saver || projectId !== detail?.project.id) return
      const result = await lms.request('projects.submit', { projectId, expectedRevision: queue.revision, draft: p })
      if (queue !== saver) return
      const next = await lms.request('projects.detail', { projectId })
      if (queue !== saver) return
      adoptProject(next)
      if (route === 'board') {
        render()
        content.querySelector('.style-board')?.classList.add('celebrate')
      }
      message(`Version ${result.submissionVersion}을 제출했습니다.`)
    } catch (error) {
      if (queue === saver) {
        if (error.status === 409) saveState = 'conflict'
        message(error.message)
        updateCloudStatus()
      }
    } finally { submitting = false; if (btn?.isConnected) btn.disabled = false }
  },
  print: async () => {
    const context = managed && detail ? {
      projectId: detail.project.id, studentCode: detail.profile.studentCode, alias: detail.profile.alias,
      className: detail.profile.className || detail.profile.classId, projectTitle: detail.project.projectTitle,
      submissionVersion: detail.project.submissionVersion, submittedAt: detail.project.submittedAt,
      status: detail.project.status, assessment: detail.assessment?.published === true ? detail.assessment : null,
      feedback: detail.feedback, recommendations: editable() ? undefined : detail.stageData?.recommendation?.recommendations,
    } : {
      projectId: current().id, studentCode: current().learner.code, alias: current().learner.alias,
      projectTitle: '오늘의 핏, 내가 고쳐 입는 의복', status: current().completedSteps.includes('board') ? 'in_progress' : 'not_started',
      feedback: [],
    }
    await printPortfolio({ project: current(), context, hydrate: hydrateImages })
  },
  'new-project': async () => {
    if (demoMode) {
      if (!window.confirm('가상 예시 상태에서 데모를 다시 시작할까요?')) return
      history.replaceState(null, '', '#brief')
      location.reload()
      return
    }
    if (!window.confirm('현재 프로젝트를 저장한 뒤 새로운 프로젝트를 시작할까요?')) return
    try {
      if (managed) { await openProject('', true); return }
      resetActive(workspace)
      clearImageCache()
      teacherId = ''
      location.hash = 'brief'
    } catch (error) { reportSaveError(error) }
  },
  'restore-project': () => {
    if (!canReviewLocal()) return
    const selected = reviewedProject()
    if (selected === current() || !window.confirm('현재 작업을 저장하고 선택한 기록을 불러올까요?')) return
    try {
      archiveActive(workspace, { open: structuredClone(selected) })
      clearImageCache()
      teacherId = ''
      location.hash = current().lastRoute || 'board'
    } catch (error) { reportSaveError(error) }
  },
}

content.addEventListener('click', event => {
  const authButton = event.target.closest('#teacher-login-panel, #lms-session-retry')
  if (authButton) {
    const retry = authButton.id === 'lms-session-retry'
    void runLogin(authButton, () => retry ? lms.retrySession() : lms.teacherLogin(),
      retry ? '인증 상태를 확인하지 못했습니다.' : 'Google 로그인 상태를 확인하고 다시 시도해 주세요.')
    return
  }
  const target = event.target.closest('[data-action]')
  if (!target) return
  const [action, value] = target.dataset.action.split(':')
  if ((submitting || !editable()) && !['continue', 'guide', 'print', 'new-project'].includes(action)) return
  if (managed && action === 'new-project' && (!studentActive() || submitting)) return
  void actions[action]?.(current(), value)
})

content.addEventListener('input', event => {
  updateBound(event.target)
  updateOtherBound(event.target)
})
content.addEventListener('change', async event => {
  const target = event.target
  updateMultiBound(target)
  updateBound(target)
  if (target.id === 'teacher-record') {
    if (!canReviewLocal()) return
    teacherId = target.value
    render()
    document.querySelector('#teacher-record').focus()
  }
  if (['first-image', 'redesign-image'].includes(target.id) && target.files.length) {
    if (!editable() || submitting) return
    const p = current()
    const first = target.id === 'first-image'
    const section = first ? p.firstFit : p.studio
    const previousImageId = section.imageId
    target.disabled = true
    try {
      const nextImageId = await storeImage(target.files[0])
      if (current() !== p || section.imageId !== previousImageId) return
      section.imageId = nextImageId
      invalidateBoard(p)
      if (persist(true)) {
        if (route === (first ? 'first-fit' : 'studio')) render()
        clearUnusedImage(previousImageId)
        if (!managed) message('코디 도식 이미지를 저장했습니다.')
      }
    } catch (error) { message(error instanceof Error ? error.message : '이미지 저장 실패') }
    finally { target.disabled = false }
  }
})

content.addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  const data = new FormData(form)
  if (form.id === 'student-login-form') {
    await runLogin(form.querySelector('[type="submit"]'), () => lms.studentLogin(data.get('code').trim(), data.get('pin')),
      '학생 로그인을 완료하지 못했습니다. 입력과 연결 상태를 확인해 주세요.')
    return
  }
  if (form.id === 'teacher-form') {
    if (form !== content.querySelector('#teacher-form') || !canReviewLocal()) return
    const p = reviewedProject()
    for (const key of Object.keys(rubric)) {
      p.teacher[key] = { level: data.get(`${key}.level`), feedback: data.get(`${key}.feedback`).trim() }
    }
    if (persist()) message('교사 피드백을 로컬 브라우저에 저장했습니다.')
  }
  if (form.id !== 'work-form' || !editable() || submitting) return
  const p = current()
  const title = data.get('title').trim()
  if (!title) return message('작품명을 입력하세요.')
  const existing = p.studio.works.find(work => work.id === form.dataset.id)
  if (managed && !existing && p.studio.works.length >= 20) return message('프로젝트에 작품을 20개까지 등록할 수 있습니다.')
  const previousImageId = existing?.imageId
  const file = data.get('image')
  const submit = form.querySelector('[type="submit"]')
  submit.disabled = true
  try {
    const imageId = file?.size ? await storeImage(file) : existing?.imageId
    if (!imageId) return message('작품 이미지를 선택하세요.')
    if (current() !== p) return
    const work = { id: existing?.id ?? createId(), title, imageId, permission: data.get('permission') === 'on' }
    for (const name of ['type', 'color', 'silhouette', 'feature', 'tpo']) work[name] = data.get(name).trim()
    if (existing) Object.assign(existing, work)
    else p.studio.works.push(work)
    for (const [slot, id] of Object.entries(p.studio.replacements)) {
      if (id === work.id && work.type !== slots[slot] && !(slot === 'top' && work.type === '원피스')) delete p.studio.replacements[slot]
    }
    invalidateBoard(p)
    if (persist(true)) {
      if (route === 'studio') render()
      if (previousImageId !== imageId) clearUnusedImage(previousImageId)
      if (!managed) message('작품 카드와 이미지를 저장했습니다.')
    }
  } catch (error) {
    message(error instanceof Error ? error.message : '이미지 저장 실패')
  } finally { submit.disabled = false }
})

function adoptProject(next) {
  saver?.stop()
  clearImageCache()
  detail = next
  workspace.active = next.draft
  lastFeedbackCheck = Date.now()
  saveState = 'idle'
  lastSaved = next.project.updatedAt ? localTime(next.project.updatedAt) : ''
  saver = createDraftSaver({
    revision: next.project.revision,
    initial: next.draft,
    read: current,
    write: (draft, expectedRevision) => {
      if (!navigator.onLine) throw new Error('인터넷 연결이 끊어졌습니다.')
      return lms.request('projects.save', { projectId: next.project.id, expectedRevision, draft })
    },
    report: (state, result) => {
      saveState = state
      if (state === 'saved') {
        lastSaved = localTime()
        Object.assign(detail.project, result)
      }
      updateCloudStatus()
    },
  })
}

const localTime = (value = Date.now()) => new Date(value).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })

async function openProject(projectId, newProject = false, discard = false) {
  if (!studentActive() || opening || submitting) return
  opening = true
  const queue = saver
  const epoch = authEpoch
  try {
    if (!discard) await queue.flush()
    if (epoch !== authEpoch || queue !== saver) return
    const next = await lms.request('projects.open', { projectId, newProject })
    if (epoch !== authEpoch || queue !== saver) return
    if (!discard && queue.dirty) {
      if (!newProject && next.project.id === detail.project.id) {
        throw new Error('기록을 불러오는 중에 새 입력이 있습니다. 저장 완료 후 다시 시도해 주세요.')
      }
      await queue.flush()
      if (epoch !== authEpoch || queue !== saver || queue.dirty) return
    }
    adoptProject(next)
    const target = next.draft.lastRoute || 'brief'
    if (location.hash === '#' + target) setRoute()
    else location.hash = target
  } finally { if (epoch === authEpoch) opening = false }
}

let refreshing = false
let lastFeedbackCheck = 0
async function refreshFeedback(rerender = true) {
  if (!studentActive() || refreshing || document.hidden) return
  if (!rerender && Date.now() - lastFeedbackCheck < 180000) return
  refreshing = true
  const queue = saver
  const previous = detail.project.status
  try {
    const fresh = await lms.request('projects.inbox', {
      projectId: detail.project.id, ...(rerender ? {} : {
        inboxVersion: detail.inboxVersion, submissionVersion: detail.inboxSubmissionVersion ?? detail.project.submissionVersion,
      }),
    })
    if (queue !== saver) return
    lastFeedbackCheck = Date.now()
    if (!fresh.unchanged) {
      detail.feedback = fresh.feedback
      detail.assessment = fresh.assessment
      detail.inboxVersion = fresh.inboxVersion
      detail.inboxSubmissionVersion = fresh.project.submissionVersion
    }
    if (previous !== fresh.project.status && !queue.dirty && !submitting) {
      if (queue.revision !== fresh.project.revision) {
        saveState = 'conflict'
      }
      detail.project.status = fresh.project.status
      if (mainSteps.includes(route) && !content.contains(document.activeElement)) render()
    }
    renderAccount()
    if (rerender && route === 'feedback') render()
  } catch (error) {
    if (queue === saver && [401, 403].includes(error.status)) await lms.logout()
    else if (rerender) throw error
  } finally { refreshing = false }
}

function showLoginError(value) {
  loginError = value
  const alert = content.querySelector('#lms-login-error')
  if (alert) alert.textContent = value
  else if (value) message(value)
}

async function runLogin(button, operation, fallback) {
  if (!lms || lmsState !== 'ready' || session || loginPending) return
  loginPending = true
  button.disabled = true
  button.setAttribute('aria-busy', 'true')
  showLoginError('')
  try { await operation() }
  catch (error) {
    const authMessages = {
      'auth/unauthorized-domain': 'Firebase Authentication의 승인된 도메인에 현재 주소의 호스트를 추가해 주세요.',
      'auth/operation-not-allowed': 'Firebase Authentication에서 해당 로그인 방식이 활성화되어 있는지 운영자에게 문의하세요.',
      'auth/popup-blocked': '이 사이트의 로그인 팝업을 허용하고 다시 시도해 주세요.',
      'auth/popup-closed-by-user': '로그인 창이 닫혔습니다. 다시 시도할 수 있습니다.',
      'auth/custom-token-mismatch': '웹 앱과 학습 서버의 Firebase 프로젝트가 다릅니다. 운영자에게 문의하세요.',
      'auth/invalid-custom-token': '학습 서버의 Firebase 서비스 계정 설정을 확인해 주세요.',
      'auth/network-request-failed': 'Firebase에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.',
      'auth/user-disabled': '이 계정으로 로그인할 수 없습니다. 담당 교사에게 문의하세요.',
    }
    showLoginError(error.code ? (authMessages[error.code] ?? fallback) : (error.message || fallback))
  } finally {
    loginPending = false
    button.disabled = false
    button.removeAttribute('aria-busy')
  }
}

function clearAccount() {
  authEpoch++
  saver?.stop()
  saver = null
  session = undefined
  detail = undefined
  workspace.active = createProject()
  saveState = 'idle'
  lastSaved = ''
  opening = false
  submitting = false
  lastFeedbackCheck = 0
  clearImageCache()
  clearTimeout(toastTimer)
  document.querySelector('#status').textContent = ''
  document.querySelector('#status').classList.remove('visible')
}

async function enableLms() {
  if (!managed || !__FIREBASE_ACCESS_ENABLED__) return
  try {
    const { connectLms } = await import('./lms/client.js')
    lms = connectLms((account, project) => {
      const active = Boolean(session)
      clearAccount()
      lmsState = 'ready'
      session = account
      loginError = ''
      retrySession = false
      if (project) adoptProject(project)
      if (active && !account) location.hash = 'home'
      if (account?.role === 'student' && route === 'student-login') location.hash = current().lastRoute || 'brief'
      setRoute()
    }, (error, { retry = false } = {}) => {
      clearAccount()
      lmsState = 'ready'
      retrySession = retry
      render()
      showLoginError(error.message || '학교 학습 서버에서 로그인 상태를 확인하지 못했습니다.')
    })
    document.querySelector('#lms-logout').addEventListener('click', async () => {
      if (saver?.dirty) {
        try { await saver.flush() }
        catch { if (!window.confirm('서버에 저장되지 않은 내용이 있습니다. 이 탭의 작업을 닫고 로그아웃할까요?')) return }
      }
      try {
        await lms.logout()
        clearAccount()
        location.hash = 'home'
        setRoute()
      } catch (error) { message(error.message) }
    })
    document.querySelector('#cloud-retry').addEventListener('click', () => { void saver?.flush().catch(() => {}) })
    document.querySelector('#cloud-refresh').addEventListener('click', () => {
      if (saver?.dirty && !window.confirm('저장되지 않은 현재 입력을 지우고 서버 기록을 열까요?')) return
      void openProject(detail?.project.id, false, true).catch(error => message(error.message))
    })
    window.addEventListener('offline', () => updateCloudStatus())
    window.addEventListener('online', () => { updateCloudStatus(); void saver?.flush().catch(() => {}) })
    window.addEventListener('beforeunload', event => {
      if (saver?.dirty) { event.preventDefault(); event.returnValue = '' }
    })
    window.addEventListener('focus', () => { void refreshFeedback(false) })
    setInterval(() => { void refreshFeedback(false) }, 180000)
  } catch {
    lmsState = 'unconfigured'
    render()
  }
}

document.querySelector('#menu').addEventListener('click', event => {
  const open = navigation.classList.toggle('expanded')
  event.target.setAttribute('aria-expanded', String(open))
})
window.addEventListener('hashchange', setRoute)
if (demoMode) {
  document.title = '프로젝트 데모 | 오늘의 핏'
  const exitUrl = new URL(location.href)
  exitUrl.searchParams.delete('demo')
  exitUrl.hash = 'home'
  document.querySelector('#exit-demo').href = exitUrl.href
  document.querySelector('#demo-banner').hidden = false
}
setRoute()

async function enableOptionalAuth() {
  if (!localPractice || demoMode || !__FIREBASE_ACCESS_ENABLED__) return
  const authButton = document.querySelector('#auth')
  const accountStatus = document.querySelector('#account-status')
  function setRole(role, text) {
    accountRole = role
    accountStatus.textContent = text
    if (role !== 'admin') teacherId = ''
    if (route === 'teacher') render()
  }
  try {
    const [{ auth }, firebase, { isAdminUser }] = await Promise.all([
      import('./firebaseConfig.js'), import('firebase/auth'), import('./adminAccess.js'),
    ])
    if (!auth) throw new Error('Firebase 설정 누락')
    authButton.hidden = false
    authButton.disabled = true
    firebase.onAuthStateChanged(auth, user => {
      authButton.textContent = user ? '로그아웃' : 'Google 로그인'
      authButton.disabled = false
      if (isAdminUser(user)) setRole('admin', '등록된 관리자 계정')
      else if (user) setRole('student', 'Google 로그인됨')
      else setRole('guest', '로컬 테스트 모드')
    }, () => setRole('unavailable', 'Google 로그인 상태 확인 실패'))
    authButton.addEventListener('click', async () => {
      authButton.disabled = true
      try {
        if (auth.currentUser) await firebase.signOut(auth)
        else await firebase.signInWithPopup(auth, new firebase.GoogleAuthProvider())
      } catch (error) {
        const errors = {
          'auth/popup-closed-by-user': '로그인 창을 닫았습니다. 다시 시도할 수 있습니다.',
          'auth/popup-blocked': '브라우저에서 로그인 팝업을 허용하세요.',
          'auth/unauthorized-domain': 'Firebase Auth의 승인된 도메인에 현재 주소를 추가하세요.',
          'auth/network-request-failed': '네트워크에 연결한 뒤 다시 로그인하세요.',
          'auth/operation-not-allowed': 'Firebase Console에서 Google 로그인을 활성화하세요.',
        }
        message(errors[error?.code] ?? 'Google 로그인 상태를 변경하지 못했습니다. 다시 시도하세요.')
      }
      finally { authButton.disabled = false }
    })
  } catch {
    setRole('unavailable', 'Google 로그인 초기화 실패')
  }
}

void enableOptionalAuth()
void enableLms()
