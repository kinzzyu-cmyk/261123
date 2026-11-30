export const CONDITION_OPTIONS = Object.freeze({
  purpose: ['학교 작품전 발표', '전공 프로젝트 발표', '면접', '학교생활', '전시회 관람', '야외 활동', '일상생활'],
  weather: ['추운 날', '선선한 날', '따뜻한 날', '더운 날', '비 오는 날', '바람이 강한 날'],
  activity: ['주로 앉아 있는 활동', '발표 및 짧은 이동', '작품을 들고 이동하는 활동', '장시간 이동', '야외 활동'],
  fit: ['슬림핏', '레귤러핏', '릴랙스핏', '오버핏'],
  color: ['뉴트럴', '모노톤', '웜톤 계열', '쿨톤 계열', '포인트 컬러'],
})

export const DEFAULT_CONDITIONS = Object.freeze({
  purpose: '학교 작품전 발표',
  weather: '선선한 날',
  activity: '작품을 들고 이동하는 활동',
  walkMinutes: 10,
  fit: '레귤러핏',
  color: '뉴트럴',
})

export const LONG_WALK_MINUTES = 45
export const RECOMMENDATION_RULE_VERSION = 1

const COLOR_MAP = Object.freeze({
  뉴트럴: ['웜 그레이', '뮤트 브라운'],
  모노톤: ['차콜', '오프화이트'],
  '웜톤 계열': ['카멜', '테라코타'],
  '쿨톤 계열': ['네이비', '더스티 블루'],
  '포인트 컬러': ['오프화이트', '코발트 블루'],
})

const PURPOSE_GARMENTS = Object.freeze({
  '학교 작품전 발표': ['기본 셔츠', '테일러드 재킷', '얇은 포트폴리오 백'],
  '전공 프로젝트 발표': ['히든 버튼 셔츠', '테일러드 재킷', '얇은 포트폴리오 백'],
  면접: ['무지 칼라 셔츠', '싱글브레스트 재킷', '단색 서류 가방'],
  학교생활: ['옥스퍼드 셔츠', '단정한 카디건', '가벼운 토트백'],
  '전시회 관람': ['단색 셔츠', '부드러운 어깨선의 재킷', '작은 크로스 백'],
  '야외 활동': ['가벼운 칼라 셔츠', '커버올 재킷', '양손을 비우는 백팩'],
  일상생활: ['편안한 칼라 셔츠', '셔츠형 재킷', '작은 토트백'],
})

const FIT_NOTES = Object.freeze({
  슬림핏: '몸에 가까운 선을 유지하되 팔과 무릎이 움직일 여유를 확인합니다.',
  레귤러핏: '정돈된 선과 보폭에 필요한 여유를 함께 확인합니다.',
  릴랙스핏: '넓어진 여유분을 활용하되 밑단이 신발에 닿는 위치를 확인합니다.',
  오버핏: '넓은 부피가 작품이나 이동 동선에 걸리지 않는지 확인합니다.',
})

export function normalizeConditions(input = {}) {
  const conditions = { ...DEFAULT_CONDITIONS }
  for (const [key, options] of Object.entries(CONDITION_OPTIONS)) {
    if (options.includes(input?.[key])) conditions[key] = input[key]
  }
  const minutes = Number(input?.walkMinutes ?? conditions.walkMinutes)
  if (Number.isFinite(minutes)) conditions.walkMinutes = Math.max(0, Math.min(120, Math.round(minutes)))
  return conditions
}

function paletteFor(color, index) {
  const base = COLOR_MAP[color] || COLOR_MAP.뉴트럴
  if (index === 1) return [base[0], color === '포인트 컬러' ? '라임 옐로' : base[1]]
  if (index === 2) return [color === '모노톤' ? '블랙' : base[0], color === '포인트 컬러' ? base[1] : '딥 와인']
  return [...base]
}

function weatherLayer(weather, fallback) {
  if (weather === '추운 날') return `보온 안감을 더한 ${fallback}`
  if (weather === '더운 날') return `통기성을 고려한 경량 ${fallback}`
  if (weather === '따뜻한 날') return `가벼운 안감의 ${fallback}`
  if (weather === '비 오는 날') return `발수 소재를 고려한 ${fallback}`
  if (weather === '바람이 강한 날') return `여밈을 고정할 수 있는 ${fallback}`
  return fallback
}

function sharedReason(c, detail) {
  return `${c.purpose}이라는 TPO와 ${c.weather} 수업 시나리오를 함께 고려했습니다. ${c.activity}, 걷기 ${c.walkMinutes}분 조건에서 ${detail}`
}

export function recommendLooks(input = {}) {
  const c = normalizeConditions(input)
  const longWalk = c.walkMinutes >= LONG_WALK_MINUTES || c.activity === '장시간 이동'
  const active = longWalk || c.activity === '야외 활동'
  const carrying = c.activity === '작품을 들고 이동하는 활동'
  const [classicTop, classicOuter, classicBag] = PURPOSE_GARMENTS[c.purpose]
  const classicPalette = paletteFor(c.color, 0)
  const smartPalette = paletteFor(c.color, 1)
  const creativePalette = paletteFor(c.color, 2)
  const classicBottom = longWalk
    ? '신발 윗선보다 조금 짧은 스트레이트 슬랙스'
    : '신발 윗선에 닿는 스트레이트 슬랙스'

  return [
    {
      id: 'classic-formal', number: 'LOOK 01', name: 'CLASSIC FORMAL', korean: '단정한 클래식 스타일', tone: 'classic',
      items: {
        top: classicTop,
        bottom: classicBottom,
        outer: weatherLayer(c.weather, classicOuter),
        shoes: '낮은 굽의 로퍼',
        accessory: classicBag,
      },
      colors: classicPalette,
      silhouette: `${c.fit} 기반의 정돈된 I 실루엣`,
      reason: sharedReason(c, longWalk
        ? '하의 밑단이 신발에 걸릴 가능성을 줄이는 디자인 가설로 기장을 조금 짧게 제안합니다.'
        : `${classicTop}와 ${classicOuter}로 착용 목적에 맞는 인상을 구성하고 기본 기장을 유지합니다.`),
      activityNote: longWalk
        ? `기본 걷기 실험에서는 겉옷과 로퍼를 유지하고 하의 기장 조절을 관찰합니다. ${FIT_NOTES[c.fit]}`
        : `계단과 보폭에서 밑단을 직접 확인합니다. ${FIT_NOTES[c.fit]}`,
      editable: '슬랙스 밑단선, 재킷 여밈, 가방 스트랩 길이',
    },
    {
      id: 'smart-comfort', number: 'LOOK 02', name: 'SMART COMFORT', korean: '활동성을 고려한 스마트 스타일', tone: 'smart',
      items: {
        top: c.weather === '더운 날' ? '오픈 칼라 셔츠' : '미니멀 니트 톱',
        bottom: longWalk ? '발목이 드러나는 여유 있는 테이퍼드 팬츠' : '복사뼈 길이의 테이퍼드 팬츠',
        outer: weatherLayer(c.weather, '구조적인 쇼트 블루종'),
        shoes: active ? '쿠셔닝을 고려한 미니멀 스니커즈' : '플랫 더비 슈즈',
        accessory: carrying || active ? '양손을 비울 수 있는 크로스 백' : '작은 숄더 백',
      },
      colors: smartPalette,
      silhouette: `${c.fit} 기반의 상의 짧고 하의 여유 있는 실루엣`,
      reason: sharedReason(c, carrying
        ? '작품을 들 수 있게 가방을 몸에 고정하고, 이동 시간이 길어질 때 하의와 신발 구조를 검토합니다.'
        : '걷는 조건에 따라 하의 기장과 신발 구조를 조절한 뒤 실제 움직임으로 확인합니다.'),
      activityNote: '편안함은 소재와 개인에 따라 달라지므로 실제 착용, 앉기, 걷기 테스트가 필요합니다.',
      editable: '팬츠 여유분, 블루종 길이, 신발 종류',
    },
    {
      id: 'creative-point', number: 'LOOK 03', name: 'CREATIVE POINT', korean: '개성을 강조한 디자인 스타일', tone: 'creative',
      items: {
        top: '비대칭 절개 포인트 톱',
        bottom: longWalk ? '종아리 위 길이의 랩 오버 팬츠' : '긴 랩 오버 와이드 팬츠',
        outer: weatherLayer(c.weather, '칼라리스 크롭 재킷'),
        shoes: active ? '발을 고정하는 스트랩 슈즈' : '스퀘어 토 플랫',
        accessory: '학생 제작 포인트 브로치',
      },
      colors: creativePalette,
      silhouette: `${c.fit} 기반의 비대칭 A 실루엣`,
      reason: sharedReason(c, '전공 정체성은 비대칭 절개와 강조색으로 표현하되, 이동이 길어질 때에는 밑단 폭과 길이가 보행을 방해하지 않는지 검토하게 합니다.'),
      activityNote: '포인트 요소가 발표 자료나 작품 운반 동선과 충돌하지 않는지 모의 동작으로 확인합니다.',
      editable: '비대칭 선의 위치, 강조색 면적, 랩 패널 길이',
    },
  ]
}

export function compareConditions(a, b) {
  const left = normalizeConditions(a)
  const right = normalizeConditions(b)
  const uncontrolled = Object.keys(CONDITION_OPTIONS).filter(key => left[key] !== right[key])
  return {
    controlled: uncontrolled.length === 0,
    uncontrolled,
    walkChanged: left.walkMinutes !== right.walkMinutes,
  }
}

export function compareLook(aConditions, bConditions, lookIndex = 0) {
  const safeIndex = Math.max(0, Math.min(2, Math.trunc(Number(lookIndex)) || 0))
  const a = recommendLooks(aConditions)[safeIndex]
  const b = recommendLooks(bConditions)[safeIndex]
  const labels = { top: '상의', bottom: '하의', outer: '겉옷', shoes: '신발', accessory: '액세서리' }
  const row = (key, label, left, right) => ({ key, label, a: left, b: right, changed: left !== right })
  const rows = Object.entries(labels).map(([key, label]) => row(key, label, a.items[key], b.items[key]))
  const styleRows = [
    row('mainColor', '주조색', a.colors[0], b.colors[0]),
    row('accentColor', '강조색', a.colors[1], b.colors[1]),
    row('silhouette', '실루엣', a.silhouette, b.silhouette),
  ]
  return { a, b, rows, styleRows, ...compareConditions(aConditions, bConditions) }
}

