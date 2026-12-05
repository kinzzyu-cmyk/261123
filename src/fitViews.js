export const routes = [
  ['home', 'HOME', '수업 시작'], ['brief', 'DESIGN BRIEF', '의뢰 조건 분석'],
  ['first-fit', 'MY FIRST FIT', '첫 코디와 사전 예측'], ['recommendation', 'FIT RECOMMENDATION', '조건과 추천'],
  ['lab', 'FIT LAB', 'A/B 비교 실험'], ['studio', 'MY DESIGN STUDIO', '자작 의상 재설계'],
  ['review', 'DESIGN REVIEW', '피드백과 성찰'], ['board', 'MY STYLE BOARD', '최종 제안 보드'],
  ['teacher', 'TEACHER DASHBOARD', '교사용 학습 확인'],
]

export const slots = { top: '상의', bottom: '하의', outer: '겉옷', shoes: '신발', accessory: '액세서리' }
export const conditionLabels = { purpose: 'TPO 및 착용 목적', weather: '날씨', activity: '활동', walkMinutes: '걷는 시간', fit: '핏', color: '선호 색상' }
export const briefFields = { impression: '의뢰인이 원하는 인상', problem: '의뢰인이 겪고 있는 문제', presentation: '발표 상황에서 고려할 조건', movement: '이동 상황에서 고려할 조건', designProblem: '내가 해결하고 싶은 디자인 문제' }
export const labFields = { observation: '실제 화면에서 관찰한 사실', changedDetail: '달라진 의복 디테일', maintainedDetail: '유지된 의복 디테일', interpretation: '변화가 발생한 이유에 대한 나의 해석', expectedEffect: '내가 예상하는 착용 효과', needsTest: '실제 착용으로 확인해야 할 사항' }
export const studioFields = { replacedItem: '교체한 품목', replaceReason: '교체한 이유', maintainedReason: '유지한 품목과 이유', colorChange: '배색 변화', silhouetteChange: '실루엣 변화', proportionChange: '상하 비례 변화', clientConnection: '의뢰인의 요구와 연결되는 디자인 근거' }
export const peerFields = { peerGood: '친구의 디자인에서 좋았던 점', peerConsider: '추가로 고려하면 좋을 점', peerQuestion: '디자인 근거에 대한 질문', applyFeedback: '피드백 반영 여부', feedbackReason: '반영하거나 반영하지 않은 이유' }
export const rubric = { brief: '의뢰 조건 해석', inquiry: '데이터 기반 비교 탐구', redesign: '전공 표현 및 디자인 재설계', reflection: '비판적 활용 및 성찰' }

export const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])
export const display = value => value || value === 0 ? escape(value) : '<span class="muted">미기록</span>'
export const pick = (object, path) => path.split('.').reduce((value, key) => value?.[key], object)
export const button = (label, action, kind = '') => `<button type="button" class="button ${kind}" data-action="${action}">${label}</button>`
export const label = (name, control) => `<label class="field"><span>${name}</span>${control}</label>`
export const imageSlot = (id, alt) => id ? `<img class="asset" data-image="${escape(id)}" alt="${escape(alt)}" hidden>` : ''
export const list = (object, labels) => `<dl class="facts">${Object.entries(labels).map(([key, title]) => `<div><dt>${title}</dt><dd>${display(object[key])}</dd></div>`).join('')}</dl>`
export const card = (title, body, extra = '') => `<section class="card ${extra}"><h2>${title}</h2>${body}</section>`
export const headings = (route, title, description) => `<header class="page-head"><p class="eyebrow">${routes.find(([id]) => id === route)[1]}</p><h1>${title}</h1><p>${description}</p></header>`

const shades = { classic: ['#b6a58c', '#4a4540'], smart: ['#d1bd9f', '#6d7567'], creative: ['#a88779', '#6c3c45'] }
const colorSamples = new Map(Object.entries({
  '웜 그레이': '#a1978a', '뮤트 브라운': '#775c4e', '차콜': '#343438', '오프화이트': '#eee8db',
  '카멜': '#ad7a47', '테라코타': '#ad5d45', '네이비': '#28364a', '더스티 블루': '#768b9d',
  '코발트 블루': '#2851a4', '라임 옐로': '#d5df61', '블랙': '#252327', '딥 와인': '#6c293e',
}))
const swatchColor = value => /^#[0-9a-f]{6}$/i.test(value) ? value : colorSamples.get(value) ?? '#ffffff'

export function sketch(tone = 'classic', type = 'outfit', shortened = false, colors = shades[tone]) {
  const [jacket, trousers] = shades[tone]
  const hem = shortened ? 188 : 204
  const accent = /^#[0-9a-f]{6}$/i.test(colors?.[1]) ? colors[1] : trousers
  const main = /^#[0-9a-f]{6}$/i.test(colors?.[0]) ? colors[0] : jacket
  const garment = {
    classic: 'M81 61 63 72 51 113 66 119 76 95 75 128 126 128 125 95 135 119 150 113 137 72 119 61 101 75Z',
    smart: 'M82 61 60 72 45 110 63 120 74 92 71 118 131 118 127 92 138 120 155 110 140 72 120 61 101 73Z',
    creative: 'M83 61 60 71 52 111 65 123 78 88 73 129 128 108 126 89 136 119 151 111 140 72 119 61 100 79Z',
  }[tone]
  const seams = {
    classic: '<path d="m81 68 6 15 5-3 9 14 8-14 5 3 6-15M101 94v32M108 94h10m-38 15h13m16 0h13"/><circle cx="104" cy="101" r=".9"/><circle cx="104" cy="111" r=".9"/>',
    smart: '<path d="m82 65 19 12 19-12m-21 13h4v40m-30-5h57m-51-8 8-7m34 7-8-7M55 112l10 4m72 0 11-5"/>',
    creative: '<path d="M86 64 100 79l16-14M100 79 82 124m25-42 14-7m-10 13 13-6M76 119l50-22"/>',
  }[tone]
  const pantEdges = {
    classic: [72, 126, 92, 109],
    smart: [77, 122, 93, 107],
    creative: [64, 133, 91, 109],
  }[tone]
  const [hemLeft, hemRight, insideLeft, insideRight] = pantEdges
  return `<svg class="sketch sketch--${type}" viewBox="0 0 200 238" role="img" aria-label="${type === 'hem' ? '하의 밑단과 신발 윗선 도식' : '교육용 의복 도식'}">
    <g fill="none" stroke="#a39583" stroke-width=".55" opacity=".58"><path d="M30 20v196M170 20v196M22 53h156M22 130h156M22 208h156M100 15v207" stroke-dasharray="3 5"/><path d="M29 28h9m-9 7h5m-5 7h5m-5 24h9m-9 7h5m-5 7h5m-5 63h9m-9 7h5m-5 7h5m-5 60h9"/></g>
    <g stroke="#302822" stroke-width="1.15" stroke-linejoin="round">
      <path fill="${type === 'hem' ? '#b6a58c' : accent}" d="M76 119h49L${hemRight} ${hem}h${insideRight - hemRight}L100 146l${insideLeft - 100} ${hem - 146}H${hemLeft}Z"/>
      <path fill="none" opacity=".53" d="M80 128h40m-19 0v15m-15-9v${hem - 140}m29 ${140 - hem}v${hem - 140}M${hemLeft + 2} ${hem - 4}h${insideLeft - hemLeft - 4}m${insideRight - insideLeft + 4} 0h${hemRight - insideRight - 4}"/>
      <path fill="#443932" d="M72 204h18l1 10H59q0-6 13-10Zm42 0h13q14 4 14 10h-28Z"/>
      ${type === 'hem' ? `<path d="M38 204h124" stroke="#4a4540" stroke-dasharray="5 3"/><path d="M38 ${hem}h124" stroke="#9b3d29" stroke-dasharray="3 2"/>` : `<path fill="#e7d5bc" d="M93 48h14l4 15-11 10-11-10Z"/><path fill="#e7d5bc" d="M89 34q0-13 11-13t11 13q0 10-6 16-5 5-10 0-6-6-6-16Z"/><path fill="#43342b" d="M88 35q-3-20 13-16 11 1 11 16l-5-9-16 4Z"/><path fill="${main}" d="${garment}"/><path fill="#f6ede0" d="m88 63 13 12 12-12-12 27Z"/><g fill="none" stroke-width=".9">${seams}</g>`}
    </g></svg>`
}

export function home(hasDraft, demoMode = false) {
  return `<section class="hero">
    <div class="hero-copy"><p class="eyebrow hero-kicker">FASHION DESIGN STUDIO</p><h1>TODAY’S<br><em>FIT.</em></h1>
    <h2>오늘의 핏, 내가 고쳐 입는 의복</h2>
    <p>당신은 오늘의 스타일리스트입니다. 데이터를 읽고, 디자인을 선택하고, 당신만의 새로운 스타일을 완성해 보세요.</p>
    <div class="actions"><a class="button primary" href="#brief">나의 디자인 프로젝트 시작하기</a>${button('이전 학습 이어하기', 'continue', hasDraft ? '' : 'quiet')} ${button('수업 안내 보기', 'guide', 'quiet')}</div>
    ${demoMode ? '' : '<a class="button demo-launch" href="?demo=1#brief">프로젝트 데모 체험하기</a>'}</div>
    <figure class="editorial">
      <div class="editorial-media">
        <img class="editorial-photo" src="${import.meta.env.BASE_URL}fit-editorial.jpg" width="1448" height="1086" fetchpriority="high" alt="테일러드 재킷, 차콜 슬랙스, 로퍼를 착용하고 포트폴리오를 든 작품전 발표 코디 예시">
        <div class="editorial-inset" aria-hidden="true">${sketch('classic', 'outfit', false, ['#987e65', '#373133'])}</div>
      </div>
      <figcaption><strong>작품전 발표 룩</strong><span>테일러드 재킷 · 스트레이트 슬랙스</span></figcaption>
    </figure>
  </section>
  <section class="competencies" aria-label="핵심 역량">
    <article><small>01</small><strong>READ THE DATA</strong><p>데이터를 읽다</p></article>
    <article><small>02</small><strong>THINK LIKE A DESIGNER</strong><p>디자이너처럼 사고하다</p></article>
    <article><small>03</small><strong>REDESIGN YOUR FIT</strong><p>나만의 의복으로 재설계하다</p></article>
  </section>
  <section class="guide" id="course-guide" tabindex="-1"><p class="eyebrow">COURSE GUIDE</p><h2>3차시 프로젝트</h2>
    <p>TPO·날씨·활동 조건을 해석하고 자작 의상으로 재설계하는 데이터 기반 패션 코디네이션 수업</p>
    <p>서울디자인고등학교 패션디자인과 2학년 의상디자인 전공심화동아리 · 패션 디자인의 기초, 패션 코디네이션, 패션 드로잉, 고등학교 미술 표현 영역</p>
    <ol class="lesson-list"><li><strong>1차시 · 50분</strong>문제 발견, 의뢰 분석, 최초 디자인과 사전 예측</li><li><strong>2차시 · 50분</strong>조건 입력, 추천 관찰, A/B 실험과 근거 해석</li><li><strong>3차시 · 50분</strong>자작 의상으로 재설계, 동료 피드백과 최종 성찰</li></ol>
    <details><summary>최종 결과물 예시 보기</summary>
    <article class="style-board" aria-label="수업용 스타일 제안 보드 예시">
      <header class="board-head"><div><p class="eyebrow">수업 예시</p><h2>전시 발표와 이동을 위한 코디</h2></div></header>
      <div class="board-grid">
        <div>${card('의뢰 분석과 첫 구상', '<p>단정한 발표 인상을 유지하고 작품을 들고 걷기 쉽게 구성한다.</p><p>기본 셔츠, 스트레이트 슬랙스, 테일러드 재킷, 낮은 굽 로퍼를 구상했다. 걷는 시간이 길어지면 밑단을 조금 올릴 수 있다고 예상했다.</p>')}</div>
        <div>${card('A/B 실험', comparisonTable([
          { label: '걷기', a: '10분', b: '60분', changed: true },
          { label: '하의', a: '신발 윗선에 닿는 기장', b: '윗선보다 조금 짧은 기장', changed: true },
          { label: '유지 요소', a: '재킷과 로퍼', b: '재킷과 로퍼', changed: false },
        ]) + '<p>학교 작품전 발표 · 선선한 날 · 작품 운반 · 레귤러핏 · 뉴트럴</p>')}</div>
        <div>${card('시스템 추천 · 학생 수정', `<div class="split"><figure class="look-art">${sketch('classic')}<figcaption>추천 · 테일러드 재킷</figcaption></figure><figure class="look-art">${sketch('smart', 'outfit', true, ['#c6b59d', '#755648'])}<figcaption>수정 개념도 · 자작 쇼트 재킷</figcaption></figure></div><p>재킷을 짧게 바꿔 단정한 어깨선을 유지하면서 상하 비례를 조절했다.</p>${palette('#c6b59d', '#755648')}`)}</div>
        <div>${card('동료 피드백과 성찰', '<p>동료 피드백 · “짧은 재킷이 작품을 들 때 팔의 움직임에 어떤 영향을 주나요?”</p><p>반영 · 서 있을 때뿐 아니라 작품을 들어 올린 자세를 점검한다.</p><p>성찰 · 계단과 보폭에서 밑단이 신발에 닿는지 직접 확인한다.</p>')}</div>
      </div>
      <p class="muted">이 예시는 학생 프로젝트에 저장되지 않습니다.</p>
    </article></details></section>`
}

export function select(options, value, attributes = '') {
  return `<select ${attributes}>${options.map(option => {
    const [key, text] = Array.isArray(option) ? option : [option, option]
    return `<option value="${escape(key)}"${String(value) === String(key) ? ' selected' : ''}>${escape(text)}</option>`
  }).join('')}</select>`
}

export function comparisonTable(rows, a = '조건 A', b = '조건 B') {
  return `<div class="table-wrap"><table><thead><tr><th scope="col">항목</th><th scope="col">${escape(a)}</th><th scope="col">${escape(b)}</th><th scope="col">관찰</th></tr></thead><tbody>
    ${rows.map(row => `<tr class="${row.changed ? 'changed' : ''}"><th scope="row">${row.label}</th><td>${display(row.a)}</td><td>${display(row.b)}</td><td><span class="comparison-status">${row.changed ? '변화' : '유지'}</span></td></tr>`).join('')}
    </tbody></table></div>`
}

export function palette(main, accent, { showHex = false } = {}) {
  return `<div class="palette">${[[main, '주조색'], [accent, '강조색']].map(([color, name]) => {
    const hex = showHex && colorSamples.get(color)
    return `<div class="palette-chip"><i aria-hidden="true" style="--swatch:${swatchColor(color)}"></i><div><small>${name}</small><strong>${escape(color)}${hex ? ` <span class="print-color-code">${hex}</span>` : ''}</strong></div></div>`
  }).join('')}</div>`
}

export function lookSketch(look) {
  return sketch(look.tone, 'outfit', /조금 짧은|발목이 드러나는|종아리 위/.test(look.items.bottom), look.colors.map(swatchColor))
}

export function lookCard(look, action = '') {
  return `<article class="card look look--${look.tone}">
    <header class="look-head"><p class="eyebrow">${look.number}</p><h2>${look.name}</h2><p>${look.korean}</p></header>
    <div class="look-art">${lookSketch(look)}</div>
    <div class="look-spec">${palette(...look.colors)}${list({ ...look.items, silhouette: look.silhouette }, { ...slots, silhouette: '실루엣' })}</div>
    <div class="look-notes"><h3>추천 근거</h3><p>${escape(look.reason)}</p><h3>활동 조건에서 확인할 점</h3><p>${escape(look.activityNote)}</p><h3>수정해 볼 디자인 요소</h3><p>${escape(look.editable)}</p></div>
    <div class="look-action">${action}</div></article>`
}

export function conditionsForDisplay(conditions) {
  return { ...conditions, walkMinutes: `${conditions.walkMinutes}분` }
}

export function hemComparison(comparison) {
  return `<figure class="hem-figure"><figcaption><strong>하의 기장 비교 도식</strong><div class="hem-legend"><span>신발 윗선</span><span>밑단</span></div></figcaption>
    <div class="split">${[comparison.a, comparison.b].map((look, index) => {
    const short = /조금 짧은|발목이 드러나는|종아리 위/.test(look.items.bottom)
    return `<div class="hem-panel"><strong class="hem-side">${index === 0 ? 'A' : 'B'}</strong>${sketch(look.tone, 'hem', short)}<p>${escape(look.items.bottom)}</p></div>`
  }).join('')}</div><p class="muted hem-note">두 도식의 기준 크기는 같습니다.</p></figure>`
}

export function modifiedLook(project, look) {
  const replacements = project.studio.replacements
  const works = Object.entries(replacements).map(([slot, id]) => ({
    slot, work: project.studio.works.find(work => work.id === id),
  })).filter(({ work }) => work)
  const items = { ...look.items }
  for (const { slot, work } of works) items[slot] = work.title
  return { works, items }
}
