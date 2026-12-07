import { readLabSnapshot } from './fitLab.js'
import { conditionRows, recommendationBase } from './portfolio.js'
import {
  briefFields, comparisonTable, conditionLabels, conditionsForDisplay, escape, labFields, lookSketch,
  palette, peerFields, slots, studioFields,
} from './fitViews.js'
import { assessmentMetrics, assessmentScore, formatKst, safeFilenamePart } from './lms/csvExport.js'
import { scenarioForProject } from './scenarios.js'

const reviewFields = {
  decision: '시스템 추천에 대한 학생의 판단', decisionReason: '판단의 근거', consideredCondition: '고려한 조건',
  modifiedDetail: '수정한 디테일', expectedEffect: '기대 효과', needsTest: '실제 착용으로 확인할 부분',
  pitch: '발표 핵심 문장',
}
const firstFields = {
  top: '상의', bottom: '하의', outer: '겉옷', shoes: '신발', accessory: '액세서리', silhouette: '최초 디자인 구상',
  reason: '디자인 선택 이유', prediction: '예상되는 디자인 변화', predictionReason: '사전 예측 내용',
}
const statusLabels = {
  not_started: '미시작', in_progress: '진행 중', submitted: '제출 완료', revision_requested: '수정 요청',
  resubmitted: '재제출 완료', completed: '평가 완료',
}
const printTypes = { portfolio: 'PORTFOLIO', full: 'LEARNING_PROCESS', 'full-assessment': 'ASSESSMENT' }
const identityLabels = { code: '학습자 코드', alias: '학생 별명', className: '학급', title: '프로젝트명' }
const missing = '<span class="print-missing">미기록</span>'
const shown = value => value || value === 0 ? escape(value) : missing
const prose = value => `<p class="print-prose">${shown(value)}</p>`
const needsContinuation = value => typeof value === 'string' &&
  value.split('\n').reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / 42)), 0) >= 20
const flowClass = value => needsContinuation(value) ? ' print-flow' : ''
const wideField = value => typeof value === 'string' && (value.length > 160 || value.split('\n').length > 3) && !needsContinuation(value)
const facts = (object = {}, labels = {}, continuation = () => '') => `<dl class="print-facts">${Object.entries(labels).map(([key, title]) => {
  const value = object?.[key]
  const heading = continuation(key, title)
  return `<div class="print-field${flowClass(value)}${wideField(value) ? ' print-field--wide' : ''}"><dt>${escape(title)}</dt><dd>${heading === false ? shown(value) : continuedText(value, heading || title, shown(value))}</dd></div>`
}).join('')}</dl>`
const section = (eyebrow, title, body, extra = '') => `<section class="print-section ${extra}"><header><p>${escape(eyebrow)}</p><h2>${escape(title)}</h2></header>${body}</section>`
const factGroup = (title, object, labels, continuation) => `<div class="print-fact-group"><h3>${escape(title)}</h3>${facts(object, labels, continuation)}</div>`
const image = (id, alt, empty = '등록된 이미지 없음') => id
  ? `<div class="print-image"><img data-image="${escape(id)}" alt="${escape(alt)}" hidden></div>`
  : `<div class="print-image print-image--empty"><p>${escape(empty)}</p></div>`

function continuedText(value, heading, body) {
  if (!needsContinuation(value)) return body
  return repeatedHeading(heading, [body])
}

function repeatedHeading(heading, rows) {
  return `<table class="print-continuation" aria-label="${escape(heading)}"><thead><tr><th>${escape(heading)}<span> (계속)</span></th></tr></thead>
    <tbody>${rows.map(row => `<tr><td>${row}</td></tr>`).join('')}</tbody></table>`
}

// Keep the stored newline characters. A row boundary gives the browser a place
// to break before a paragraph without moving the entire section to the next page.
const textParagraphs = value => typeof value === 'string' ? value.split(/(?<=\n)(?=[^\r\n])/) : [value]

function proseSection(eyebrow, title, value) {
  if (!wideField(value) && !needsContinuation(value)) return section(eyebrow, title, prose(value))
  const [first, ...rest] = textParagraphs(value)
  const body = rest.length ? prose(first) + repeatedHeading(title, rest.map(shown)) : repeatedHeading(title, [shown(first)])
  return section(eyebrow, title, body, 'print-flow')
}

function redesignNeedsFullWidth(studio) {
  return [studio?.replaceReason, studio?.clientConnection].some(value =>
    needsContinuation(value) || (typeof value === 'string' && (value.length >= 300 || value.split('\n').length > 4)))
}

function redesignNoteRows(title, label, value) {
  const [first, ...rest] = textParagraphs(value)
  return [
    factGroup(title, { value: first }, { value: label }, () => false),
    ...rest.map(paragraph => `<div class="print-redesign-paragraph">${shown(paragraph)}</div>`),
  ]
}

function studentIdentity(project, context) {
  return {
    code: context.studentCode || project.learner?.code, alias: context.alias || project.learner?.alias,
    className: context.className, title: context.projectTitle,
  }
}

function recommendationReason(reason) {
  const finalConsonant = letter => (letter.charCodeAt(0) - 0xac00) % 28
  // Correct the particles in generated recommendation text, including previously saved snapshots.
  return reason?.replace(/([가-힣])이라는(?= TPO와 )/g, (_, letter) =>
    letter + (finalConsonant(letter) ? '이라는' : '라는'))
    .replace(/([가-힣])로(?= 착용 목적에 맞는 인상을 구성하고)/g, (_, letter) =>
      letter + ([0, 8].includes(finalConsonant(letter)) ? '로' : '으로'))
}

function studentItems(project, look) {
  const works = project.studio?.works ?? []
  const replacements = project.studio?.replacements ?? {}
  return Object.fromEntries(Object.entries(slots).map(([key]) => {
    const work = works.find(item => item.id === replacements[key])
    return [key, work?.title ?? look?.items?.[key] ?? '']
  }))
}

function portfolioPage(project, context, fullWidthRedesign) {
  const scenario = scenarioForProject(project)
  const look = context.recommendations?.[project.studio?.selectedLook ?? 0] ?? recommendationBase(project)
  const items = studentItems(project, look)
  const replacedWorks = Object.values(project.studio?.replacements ?? {}).map(id => project.studio.works.find(work => work.id === id)).filter(Boolean)
  const finalName = replacedWorks.map(work => work.title).filter(Boolean).join(' · ')
  const maintained = Object.entries(slots).filter(([key]) => !project.studio?.replacements?.[key]).map(([, title]) => title).join(' · ')
  const replaced = Object.entries(slots).filter(([key]) => project.studio?.replacements?.[key]).map(([, title]) => title).join(' · ')
  const meta = {
    ...studentIdentity(project, context), version: context.submissionVersion ? `Version ${context.submissionVersion}` : '',
    submittedAt: formatKst(context.submittedAt), status: statusLabels[context.status] ?? context.status,
  }
  const before = look ? `<p class="print-design-name">${shown(`${look.number} · ${look.name}`)}</p>
    <div class="print-design-layout"><div class="print-design-visual"><div class="print-image print-image--sketch">${lookSketch(look)}</div>${palette(look.colors[0], look.colors[1], { showHex: true })}</div>
    <div class="print-design-details">${facts(look.items, slots)}<h3>시스템 추천 핵심 근거</h3>${prose(recommendationReason(look.reason))}</div></div>`
    : `<p class="print-design-name">${missing}</p>${image('', '시스템 추천 코디네이션', '추천 결과 없음')}`
  const after = `<p class="print-design-name">${shown(finalName)}</p><div class="print-design-layout"><div class="print-design-visual">${image(project.studio?.imageId, '학생 최종 코디네이션 이미지')}
    ${palette(project.studio?.mainColor, project.studio?.accentColor, { showHex: true })}</div><div class="print-design-details">${facts(items, slots)}
    ${facts({ maintained, replaced, modified: project.review?.modifiedDetail }, { maintained: '유지한 요소', replaced: '교체한 요소', modified: '수정한 요소' })}</div></div>`
  const works = replacedWorks.length ? replacedWorks.map(work => `<article class="print-work">${image(work.imageId, `${work.title} 자작 의상`)}
    ${factGroup('디자인 기본 정보', work, { title: '자작 의상명', type: '품목', color: '색상', silhouette: '실루엣', feature: '디테일', tpo: '활용 상황' })}</article>`).join('')
    : `<article class="print-work">${image('', '자작 의상 이미지')}</article>`
  const redesignNotes = `${factGroup('수정 근거', project.studio, { replaceReason: '핵심 디자인 수정 이유' }, () => false)}
    ${factGroup('기대 효과', project.studio, { clientConnection: '기대 효과 및 의뢰 조건과의 연결' }, () => false)}`
  const redesignContinuation = fullWidthRedesign ? `<div class="print-redesign-continuation">
    ${repeatedHeading('자작 의상을 활용한 디자인 재설계', [
      ...redesignNoteRows('수정 근거', '핵심 디자인 수정 이유', project.studio?.replaceReason),
      ...redesignNoteRows('기대 효과', '기대 효과 및 의뢰 조건과의 연결', project.studio?.clientConnection),
    ])}</div>` : ''
  return `<article class="print-page print-page--portfolio">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>오늘의 핏, 내가 고쳐 입는 의복</h1><h2>DESIGN PORTFOLIO · 개인 스타일 제안 보드</h2></div>
      <div><p>디자인 의뢰 시나리오</p><strong>${escape(scenario.korean)}</strong><br>${escape(scenario.english)}</div></header>
    ${facts(meta, { ...identityLabels, version: '제출 버전', submittedAt: '제출 일시', status: '현재 프로젝트 상태' })}
    <div class="print-design-compare">
      ${section('SYSTEM RECOMMENDATION', '시스템 추천 · 수정 전', before, 'print-design-card')}
      <div class="print-compare-mark" aria-hidden="true">→</div>
      ${section('STUDENT REDESIGN', '학생 디자인 · 수정 후', after, 'print-design-card')}
    </div>
    ${section('DESIGN REDESIGN', '자작 의상을 활용한 디자인 재설계', `<div class="print-redesign"><div class="print-works">${works}</div><div class="print-redesign-details">${factGroup('디자인 변화', project.studio, {
      replacedItem: '교체한 의상 또는 디자인 요소', maintainedReason: '유지한 디자인 요소', colorChange: '색상 변화',
      silhouetteChange: '실루엣 변화', proportionChange: '디테일·비례 변화',
    })}${fullWidthRedesign ? '' : redesignNotes}</div></div>${redesignContinuation}`, 'print-redesign-section')}
  </article>`
}

function experimentTables(project) {
  const history = project.lab?.history ?? []
  if (!history.length) return `<p>${missing}</p>`
  return history.map((record, index) => {
    const { a, b, comparison, notes, prediction } = readLabSnapshot(record)
    const heading = `A/B 비교 실험 — 실험 ${index + 1}`
    const columnPrefix = [prediction?.prediction, notes?.observation, notes?.interpretation, notes?.needsTest].some(needsContinuation)
      ? `실험 ${index + 1} · ` : ''
    return `<article class="print-experiment"><h3>${heading} · ${shown(formatKst(record.timestamp))}</h3>
      ${comparisonTable(conditionRows(a, b), `${columnPrefix}조건 A`, `${columnPrefix}조건 B`)}
      ${comparisonTable([...comparison.rows, ...comparison.styleRows], `${columnPrefix}조건 A`, `${columnPrefix}조건 B`)}
      <div class="print-experiment-notes">${facts({ controlled: comparison.controlled ? '통제 조건 충족' : '탐색 기록', changed: comparison.rows.filter(row => row.changed).map(row => row.label).join(' · '),
        maintained: comparison.rows.filter(row => !row.changed).map(row => row.label).join(' · '), prediction: prediction?.prediction,
      }, { controlled: '통제 조건', changed: '변화한 디자인 요소', maintained: '유지된 디자인 요소', prediction: '사전 예측' }, () => heading)}
      ${facts(notes, { observation: '학생의 관찰', interpretation: '학생의 해석', needsTest: '실제 착용을 통해 확인할 사항' }, () => heading)}</div></article>`
  }).join('')
}

function feedbackRecords(feedback = []) {
  if (!feedback.length) return `<p>${missing}</p>`
  return feedback.map(item => {
    const entry = item.title ? ` — ${item.title}` : ''
    return `<article class="print-feedback${flowClass(item.feedbackText)}"><h3>${shown(item.title)} · ${shown(item.feedbackType)}</h3>
      ${continuedText(item.feedbackText, `교사 피드백${entry}`, prose(item.feedbackText))}${item.response ? facts(item.response, {
        insight: '새로 알게 된 점', adoption: '피드백 반영 여부', change: '수정한 요소', reason: '반영 또는 미반영 이유',
      }, key => key === 'reason' ? `학생 피드백 반영 이유${entry}` : '') : '<p>학생 응답 · 미응답</p>'}</article>`
  }).join('')
}

function processPages(project, context) {
  const recommendation = context.recommendations?.[project.studio?.selectedLook ?? 0] ?? recommendationBase(project)
  const conditions = conditionsForDisplay(project.recommendedConditions ?? project.conditions)
  const recommendationRecord = {
    ...conditions, result: recommendation ? `${recommendation.number} · ${recommendation.name}` : '', reason: recommendationReason(recommendation?.reason),
  }
  const briefLength = Object.keys(briefFields).reduce((length, key) => length + (project.brief?.[key]?.length ?? 0), 0)
  return `<article class="print-page print-page--process">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>디자인 탐구 과정 및 성찰 기록</h1><h2>DESIGN PROCESS &amp; REFLECTION</h2></div></header>
    <div class="print-process-grid">
      <div class="print-process-intro${briefLength >= 350 ? ' print-process-intro--wide-brief' : ''}">
        ${section('01 · DESIGN BRIEF', '의뢰 조건 분석', facts(project.brief, briefFields, () => '의뢰 조건 분석'))}
        ${section('02 · MY FIRST FIT', '첫 코디와 사전 예측', `<div class="print-process-media">${image(project.firstFit?.imageId, '최초 코디네이션 이미지')}${facts({ ...project.firstFit, ...project.savedPrediction }, firstFields)}</div>`)}
        ${section('03 · FIT RECOMMENDATION', '조건과 추천 결과', facts(recommendationRecord, { ...conditionLabels, result: '시스템 추천 결과', reason: '시스템 추천 근거' }))}
      </div>
      ${section('04 · FIT LAB', 'A/B 비교 실험', experimentTables(project), 'print-lab-section')}
    </div>
  </article>`
}

function reflectionPage(project, context) {
  return `<article class="print-page print-page--reflection">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>디자인 재설계 및 성찰 기록</h1><h2>DESIGN REDESIGN &amp; REFLECTION</h2></div></header>
    <div class="print-process-summary">
      ${section('05 · MY DESIGN STUDIO', '자작 의상 재설계', facts(project.studio, { ...studioFields, clientConnection: '의뢰 조건과 디자인의 연관성' }, key => key === 'replaceReason' ? '자작 의상 재설계 — 수정 근거' : ''))}
      ${section('06 · DESIGN REVIEW', '피드백 및 성찰', facts(project.review, { ...reviewFields, ...peerFields }))}
    </div>
    ${section('TEACHER FEEDBACK', '교사 피드백 및 학생 반영 기록', feedbackRecords(context.feedback), 'print-feedback-section')}
    ${proseSection('FINAL REFLECTION', '최종 디자인 성찰', project.review?.finalReflection)}
  </article>`
}

function assessmentTables(entries) {
  const groups = []
  for (const entry of entries) {
    const continuing = needsContinuation(entry.rationale)
    if (continuing || !groups.length || groups.at(-1).continuing) groups.push({ continuing, entries: [] })
    groups.at(-1).entries.push(entry)
  }
  if (!groups.length) groups.push({ continuing: false, entries: [] })
  return groups.map(group => `<table class="print-assessment-table"><thead>
    <tr><th scope="col">평가 영역</th><th scope="col">획득 점수</th><th scope="col">배점</th><th scope="col">평가 근거</th></tr>
    ${group.continuing ? `<tr class="print-continuation-heading"><th colspan="4">교사 평가 결과 — ${shown(group.entries[0].label)} (계속)</th></tr>` : ''}
    </thead><tbody>${group.entries.map(entry => `<tr${group.continuing ? ' class="print-flow"' : ''}><th scope="row">${shown(entry.label)}</th><td>${shown(assessmentScore(entry))}</td><td>${shown(entry.points)}</td><td>${shown(entry.rationale)}</td></tr>`).join('')}</tbody></table>`).join('')
}

function assessmentPage(project, context) {
  const { assessment } = context
  if (assessment?.published !== true) return ''
  const metrics = assessmentMetrics(assessment)
  const meta = { ...studentIdentity(project, context), version: assessment.submissionVersion ? `Version ${assessment.submissionVersion}` : '',
    publishedAt: formatKst(assessment.publishedAt) }
  return `<article class="print-page print-page--assessment">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>공개된 교사 평가 결과</h1><h2>PROCESS-BASED ASSESSMENT</h2></div></header>
    <div class="print-assessment-overview">
      <div class="print-assessment-meta">${facts(meta, { ...identityLabels, version: '평가 대상 제출 버전', publishedAt: '평가 공개 일시' })}</div>
      <div class="print-assessment-score">
        <p>총점 / 총배점 <strong>${shown(metrics.total)} / ${shown(metrics.maximum)}</strong></p>
        <p>백분율 <strong>${metrics.percentage == null ? missing : `${shown(metrics.percentage)}%`}</strong></p>
      </div>
    </div>
    ${assessmentTables(assessment.entries ?? [])}
    ${proseSection('FINAL FEEDBACK', '교사 최종 피드백', assessment.finalFeedback)}
  </article>`
}

export function buildPrintPortfolio(project, context = {}, option = 'full') {
  const fullWidthRedesign = redesignNeedsFullWidth(project.studio)
  const portfolio = portfolioPage(project, context, fullWidthRedesign)
  const process = option === 'portfolio' ? '' : processPages(project, context) + reflectionPage(project, context)
  const assessment = option === 'full-assessment' ? assessmentPage(project, context) : ''
  return `<div class="fit-print-document">${portfolio}${process}${assessment}</div>`
}

export function printFilename(context = {}, now = new Date(), option = 'full') {
  const code = safeFilenamePart(context.studentCode || 'learner')
  const version = safeFilenamePart(context.submissionVersion ? `v${context.submissionVersion}` : 'draft')
  const day = formatKst(now).slice(0, 10).replaceAll('-', '')
  return `TODAYS_FIT_${code}_${version}_${day}_${printTypes[option] ?? printTypes.full}`
}

export function choosePrintOption(assessment) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog')
    dialog.className = 'print-options-dialog'
    const evaluationAvailable = assessment?.published === true
    dialog.innerHTML = `<form method="dialog"><p class="eyebrow">PRINT · PDF</p><h2>출력 범위를 선택하세요</h2>
      <label><input type="radio" name="print-option" value="full" checked><span><strong>디자인 포트폴리오 및 학습 과정 전체</strong><small>기록 분량에 따라 페이지 자동 확장</small></span></label>
      <label><input type="radio" name="print-option" value="portfolio"><span><strong>디자인 포트폴리오만</strong><small>핵심 결과물 중심 출력</small></span></label>
      <label class="${evaluationAvailable ? '' : 'is-disabled'}"><input type="radio" name="print-option" value="full-assessment"${evaluationAvailable ? '' : ' disabled'}><span><strong>전체 + 공개된 교사 평가 결과</strong><small>${evaluationAvailable ? '공개 평가를 별도 페이지에 포함' : '공개된 평가 결과가 없습니다.'}</small></span></label>
      <p>PDF 파일명은 인쇄 창의 제목으로 제안됩니다. 배경 그래픽을 켜면 팔레트 색상이 더 정확하게 저장됩니다. 브라우저에서 추가하는 날짜와 URL을 숨기려면 ‘머리글 및 바닥글’을 끄세요.</p>
      <div class="actions"><button class="button" value="cancel">취소</button><button class="button primary" value="print">인쇄 미리보기</button></div></form>`
    document.body.append(dialog)
    dialog.addEventListener('close', () => {
      const option = dialog.returnValue === 'print' ? new FormData(dialog.querySelector('form')).get('print-option') : null
      dialog.remove()
      resolve(option)
    }, { once: true })
    dialog.showModal()
  })
}

export async function printPortfolio({ project, context = {}, hydrate }) {
  const option = await choosePrintOption(context.assessment)
  if (!option) return false
  const root = document.createElement('div')
  root.className = 'fit-print-root'
  root.innerHTML = buildPrintPortfolio(project, context, option)
  document.body.append(root)
  document.body.classList.add('printing-portfolio')
  if (hydrate) await hydrate(root, context.projectId)
  await Promise.all([...root.querySelectorAll('img[src]')].map(img => img.decode().catch(() => {})))
  const originalTitle = document.title
  const rootStyle = document.documentElement.style
  const { code, title } = studentIdentity(project, context)
  const runningHeader = [code, title, context.submissionVersion ? `Version ${context.submissionVersion}` : '']
    .filter(Boolean).join(' · ').replace(/\s+/g, ' ').trim()
  const originalHeader = rootStyle.getPropertyValue('--fit-print-header')
  if (runningHeader) rootStyle.setProperty('--fit-print-header', `"${runningHeader.replace(/["\\]/g, '\\$&')}"`)
  document.title = printFilename({ ...context, studentCode: context.studentCode || project.learner?.code }, new Date(), option)
  const cleanup = () => {
    document.body.classList.remove('printing-portfolio')
    for (const img of root.querySelectorAll('img[data-print-url]')) URL.revokeObjectURL(img.dataset.printUrl)
    root.remove()
    if (originalHeader) rootStyle.setProperty('--fit-print-header', originalHeader)
    else rootStyle.removeProperty('--fit-print-header')
    document.title = originalTitle
  }
  window.addEventListener('afterprint', cleanup, { once: true })
  window.print()
  setTimeout(() => { if (root.isConnected && !window.matchMedia('print').matches) cleanup() }, 120000)
  return true
}
