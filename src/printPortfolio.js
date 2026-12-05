import { readLabSnapshot } from './fitLab.js'
import { conditionRows, recommendationBase } from './portfolio.js'
import {
  briefFields, comparisonTable, conditionLabels, conditionsForDisplay, escape, labFields, lookSketch,
  palette, peerFields, slots, studioFields,
} from './fitViews.js'
import { assessmentMetrics, assessmentScore, formatKst, safeFilenamePart } from './lms/csvExport.js'

const reviewFields = {
  decision: '시스템 추천에 대한 학생의 판단', decisionReason: '판단의 근거', consideredCondition: '고려한 조건',
  modifiedDetail: '수정한 디테일', expectedEffect: '기대 효과', needsTest: '실제 착용으로 확인할 부분',
  pitch: '발표 핵심 문장', finalReflection: '최종 디자인 성찰',
}
const firstFields = {
  top: '상의', bottom: '하의', outer: '겉옷', shoes: '신발', accessory: '액세서리', silhouette: '최초 디자인 구상',
  reason: '디자인 선택 이유', prediction: '예상되는 디자인 변화', predictionReason: '사전 예측 내용',
}
const statusLabels = {
  not_started: '미시작', in_progress: '진행 중', submitted: '제출 완료', revision_requested: '수정 요청',
  resubmitted: '재제출 완료', completed: '평가 완료',
}
const missing = '<span class="print-missing">미기록</span>'
const shown = value => value || value === 0 ? escape(value) : missing
const prose = value => `<p class="print-prose">${shown(value)}</p>`
const facts = (object = {}, labels = {}) => `<dl class="print-facts">${Object.entries(labels).map(([key, title]) =>
  `<div${key === 'finalReflection' && object?.[key]?.length > 160 ? ' class="print-long-reflection"' : ''}><dt>${escape(title)}</dt><dd>${shown(object?.[key])}</dd></div>`).join('')}</dl>`
const section = (eyebrow, title, body, extra = '') => `<section class="print-section ${extra}"><header><p>${escape(eyebrow)}</p><h2>${escape(title)}</h2></header>${body}</section>`
const image = (id, alt, empty = '등록된 이미지 없음') => id
  ? `<div class="print-image"><img data-image="${escape(id)}" alt="${escape(alt)}" hidden></div>`
  : `<div class="print-image print-image--empty"><p>${escape(empty)}</p></div>`

function studentItems(project, look) {
  const works = project.studio?.works ?? []
  const replacements = project.studio?.replacements ?? {}
  return Object.fromEntries(Object.entries(slots).map(([key]) => {
    const work = works.find(item => item.id === replacements[key])
    return [key, work?.title ?? look?.items?.[key] ?? '']
  }))
}

function portfolioPage(project, context) {
  const look = context.recommendations?.[project.studio?.selectedLook ?? 0] ?? recommendationBase(project)
  const items = studentItems(project, look)
  const replacedWorks = Object.values(project.studio?.replacements ?? {}).map(id => project.studio.works.find(work => work.id === id)).filter(Boolean)
  const finalName = replacedWorks.map(work => work.title).filter(Boolean).join(' · ')
  const maintained = Object.entries(slots).filter(([key]) => !project.studio?.replacements?.[key]).map(([, title]) => title).join(' · ')
  const replaced = Object.entries(slots).filter(([key]) => project.studio?.replacements?.[key]).map(([, title]) => title).join(' · ')
  const meta = {
    code: context.studentCode || project.learner?.code, alias: context.alias || project.learner?.alias,
    className: context.className, title: context.projectTitle, version: context.submissionVersion ? `Version ${context.submissionVersion}` : '',
    submittedAt: formatKst(context.submittedAt), status: statusLabels[context.status] ?? context.status,
  }
  const before = look ? `<p class="print-design-name">${shown(`${look.number} · ${look.name}`)}</p>
    <div class="print-design-layout"><div class="print-design-visual"><div class="print-image print-image--sketch">${lookSketch(look)}</div>${palette(...look.colors)}</div>
    <div class="print-design-details">${facts(look.items, slots)}<h3>시스템 추천 핵심 근거</h3>${prose(look.reason)}</div></div>`
    : `<p class="print-design-name">${missing}</p>${image('', '시스템 추천 코디네이션', '추천 결과 없음')}`
  const after = `<p class="print-design-name">${shown(finalName)}</p><div class="print-design-layout"><div class="print-design-visual">${image(project.studio?.imageId, '학생 최종 코디네이션 이미지')}
    ${palette(project.studio?.mainColor, project.studio?.accentColor)}</div><div class="print-design-details">${facts(items, slots)}
    ${facts({ maintained, replaced, modified: project.review?.modifiedDetail }, { maintained: '유지한 요소', replaced: '교체한 요소', modified: '수정한 요소' })}</div></div>`
  const works = replacedWorks.length ? replacedWorks.map(work => `<article class="print-work">${image(work.imageId, `${work.title} 자작 의상`)}
    ${facts(work, { title: '자작 의상명', type: '품목', color: '색상', silhouette: '실루엣', feature: '디테일', tpo: '활용 상황' })}</article>`).join('')
    : `<article class="print-work">${image('', '자작 의상 이미지')}</article>`
  return `<article class="print-page print-page--portfolio">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>오늘의 핏, 내가 고쳐 입는 의복</h1><h2>DESIGN PORTFOLIO · 개인 스타일 제안 보드</h2></div><span>01</span></header>
    ${facts(meta, { code: '학습자 코드', alias: '학생 별명', className: '학급', title: '프로젝트명', version: '제출 버전', submittedAt: '제출 일시', status: '현재 프로젝트 상태' })}
    <div class="print-design-compare">
      ${section('SYSTEM RECOMMENDATION', '시스템 추천 · 수정 전', before, 'print-design-card')}
      <div class="print-compare-mark" aria-hidden="true">→</div>
      ${section('STUDENT REDESIGN', '학생 디자인 · 수정 후', after, 'print-design-card')}
    </div>
    ${section('DESIGN REDESIGN', '자작 의상을 활용한 디자인 재설계', `<div class="print-redesign">${works}<div>${facts(project.studio, {
      replacedItem: '교체한 의상 또는 디자인 요소', maintainedReason: '유지한 디자인 요소', colorChange: '색상 변화',
      silhouetteChange: '실루엣 변화', proportionChange: '디테일·비례 변화', replaceReason: '핵심 디자인 수정 이유',
      clientConnection: '기대 효과 및 의뢰 조건과의 연결',
    })}</div></div>`, 'print-redesign-section')}
  </article>`
}

function experimentTables(project) {
  const history = project.lab?.history ?? []
  if (!history.length) return `<p>${missing}</p>`
  return history.map((record, index) => {
    const { a, b, comparison, notes, prediction } = readLabSnapshot(record)
    return `<article class="print-experiment"><h3>실험 ${index + 1} · ${shown(formatKst(record.timestamp))}</h3>
      ${comparisonTable(conditionRows(a, b))}${comparisonTable([...comparison.rows, ...comparison.styleRows])}
      <div class="print-experiment-notes">${facts({ controlled: comparison.controlled ? '통제 조건 충족' : '탐색 기록', changed: comparison.rows.filter(row => row.changed).map(row => row.label).join(' · '),
        maintained: comparison.rows.filter(row => !row.changed).map(row => row.label).join(' · '), prediction: prediction?.prediction,
      }, { controlled: '통제 조건', changed: '변화한 디자인 요소', maintained: '유지된 디자인 요소', prediction: '사전 예측' })}
      ${facts(notes, { observation: '학생의 관찰', interpretation: '학생의 해석', needsTest: '실제 착용을 통해 확인할 사항' })}</div></article>`
  }).join('')
}

function feedbackRecords(feedback = []) {
  if (!feedback.length) return `<p>${missing}</p>`
  return feedback.map(item => `<article class="print-feedback"><h3>${shown(item.title)} · ${shown(item.feedbackType)}</h3>
    ${prose(item.feedbackText)}${item.response ? facts(item.response, { insight: '새로 알게 된 점', adoption: '피드백 반영 여부', change: '수정한 요소', reason: '반영 또는 미반영 이유' }) : '<p>학생 응답 · 미응답</p>'}</article>`).join('')
}

function processPages(project, context) {
  const recommendation = context.recommendations?.[project.studio?.selectedLook ?? 0] ?? recommendationBase(project)
  const conditions = conditionsForDisplay(project.recommendedConditions ?? project.conditions)
  const recommendationRecord = {
    ...conditions, result: recommendation ? `${recommendation.number} · ${recommendation.name}` : '', reason: recommendation?.reason,
  }
  return `<article class="print-page print-page--process">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>디자인 탐구 과정 및 성찰 기록</h1><h2>DESIGN PROCESS &amp; REFLECTION</h2></div><span>02</span></header>
    <div class="print-process-grid">
      ${section('01 · DESIGN BRIEF', '의뢰 조건 분석', facts(project.brief, briefFields))}
      ${section('02 · MY FIRST FIT', '첫 코디와 사전 예측', `<div class="print-process-media">${image(project.firstFit?.imageId, '최초 코디네이션 이미지')}${facts({ ...project.firstFit, ...project.savedPrediction }, firstFields)}</div>`)}
      ${section('03 · FIT RECOMMENDATION', '조건과 추천 결과', facts(recommendationRecord, { ...conditionLabels, result: '시스템 추천 결과', reason: '시스템 추천 근거' }))}
      ${section('04 · FIT LAB', 'A/B 비교 실험', experimentTables(project), 'print-wide print-lab-section')}
      ${section('05 · MY DESIGN STUDIO', '자작 의상 재설계', facts(project.studio, { ...studioFields, clientConnection: '의뢰 조건과 디자인의 연관성' }))}
      ${section('06 · DESIGN REVIEW', '피드백 및 성찰', `${facts(project.review, { ...reviewFields, ...peerFields })}<h3>교사 피드백 및 학생 반영 기록</h3>${feedbackRecords(context.feedback)}`, 'print-review-section')}
    </div>
  </article>`
}

function assessmentPage(assessment) {
  if (assessment?.published !== true) return ''
  const metrics = assessmentMetrics(assessment)
  return `<article class="print-page print-page--assessment">
    <header class="print-title"><div><p>TODAY'S FIT</p><h1>공개된 교사 평가 결과</h1><h2>PROCESS-BASED ASSESSMENT</h2></div><span>03</span></header>
    <p class="print-assessment-meta">평가 대상 제출 버전 · Version ${shown(assessment.submissionVersion)} &nbsp; | &nbsp; 평가 공개 일시 · ${shown(formatKst(assessment.publishedAt))}</p>
    <table class="print-assessment-table"><thead><tr><th>평가 영역</th><th>획득 점수</th><th>배점</th><th>평가 근거</th></tr></thead><tbody>
      ${(assessment.entries ?? []).map(entry => `<tr><th>${shown(entry.label)}</th><td>${shown(assessmentScore(entry))}</td><td>${shown(entry.points)}</td><td>${shown(entry.rationale)}</td></tr>`).join('')}
    </tbody><tfoot><tr><th>총점</th><td>${shown(metrics.total)}</td><td>${shown(metrics.maximum)}</td><td>${shown(metrics.percentage)}%</td></tr></tfoot></table>
    ${section('FINAL FEEDBACK', '교사 최종 피드백', prose(assessment.finalFeedback))}
  </article>`
}

export function buildPrintPortfolio(project, context = {}, option = 'full') {
  const portfolio = portfolioPage(project, context)
  const process = option === 'portfolio' ? '' : processPages(project, context)
  const assessment = option === 'full-assessment' ? assessmentPage(context.assessment) : ''
  return `<div class="fit-print-document">${portfolio}${process}${assessment}</div>`
}

export function printFilename(context = {}, now = new Date()) {
  const code = safeFilenamePart(context.studentCode || 'learner')
  const version = safeFilenamePart(context.submissionVersion ? `v${context.submissionVersion}` : 'draft')
  const day = formatKst(now).slice(0, 10).replaceAll('-', '')
  return `TODAYS_FIT_${code}_${version}_${day}`
}

export function choosePrintOption(assessment) {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog')
    dialog.className = 'print-options-dialog'
    const evaluationAvailable = assessment?.published === true
    dialog.innerHTML = `<form method="dialog"><p class="eyebrow">PRINT · PDF</p><h2>출력 범위를 선택하세요</h2>
      <label><input type="radio" name="print-option" value="full" checked><span><strong>디자인 포트폴리오 및 학습 과정 전체</strong><small>기본 2페이지, 기록이 길면 자동 확장</small></span></label>
      <label><input type="radio" name="print-option" value="portfolio"><span><strong>디자인 포트폴리오만</strong><small>핵심 결과물 중심 출력</small></span></label>
      <label class="${evaluationAvailable ? '' : 'is-disabled'}"><input type="radio" name="print-option" value="full-assessment"${evaluationAvailable ? '' : ' disabled'}><span><strong>전체 + 공개된 교사 평가 결과</strong><small>${evaluationAvailable ? '공개 평가를 별도 페이지에 포함' : '공개된 평가 결과가 없습니다.'}</small></span></label>
      <p>PDF 권장 파일명은 인쇄 창의 제목으로 제안됩니다. 브라우저 설정에서 배경 그래픽을 켜면 팔레트 색상이 더 정확하게 저장됩니다.</p>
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
  document.title = printFilename(context)
  const cleanup = () => {
    document.body.classList.remove('printing-portfolio')
    for (const img of root.querySelectorAll('img[data-print-url]')) URL.revokeObjectURL(img.dataset.printUrl)
    root.remove()
    document.title = originalTitle
  }
  window.addEventListener('afterprint', cleanup, { once: true })
  window.print()
  setTimeout(() => { if (root.isConnected && !window.matchMedia('print').matches) cleanup() }, 120000)
  return true
}
