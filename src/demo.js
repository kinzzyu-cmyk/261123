import { createProject } from './projectStore.js'
import { sketch } from './fitViews.js'

const jacketId = 'demo-clo-jacket'
const firstSketchId = 'demo-first-sketch'
const revisedSketchId = 'demo-revised-sketch'

export const demoHints = {
  home: '작품전 발표 의뢰부터 시작해 내 코디를 제안해 보세요.',
  brief: '발표할 때의 인상과 작품을 들고 이동할 때의 조건을 따로 살펴본 뒤 의뢰 분석을 저장하세요.',
  'first-fit': '예시 코디를 읽거나 수정하세요. 걷는 시간이 길어질 때 무엇이 달라질지 예측하고 저장하세요.',
  recommendation: 'TPO는 ‘학교 작품전 발표’, 날씨는 ‘선선한 날’로 확인한 뒤 작품을 들고 60분 걷는 코디를 추천받으세요.',
  lab: '‘기본 실험 10분 / 60분’과 LOOK 01을 선택하세요. 슬랙스 기장은 달라지고 재킷과 로퍼는 유지되는지 비교한 뒤 기록을 저장하세요.',
  studio: '추천 겉옷을 예시 CLO 재킷 카드로 교체하세요. 바꾼 이유를 직접 입력한 뒤 재설계 기록을 저장하세요.',
  review: '가상 동료의 피드백을 읽고 디자인을 어떻게 보완할지 판단한 뒤 피드백을 저장하세요.',
  board: '추천과 학생의 수정안을 비교하고 ‘인쇄 · PDF 저장’으로 가상 데모 보드를 출력하세요.',
}

const jacketSketch = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 300">
  <defs>
    <linearGradient id="wool"><stop stop-color="#8b6251"/><stop offset=".53" stop-color="#b1856c"/><stop offset="1" stop-color="#684639"/></linearGradient>
  </defs>
  <rect width="360" height="300" fill="#eee5d8"/>
  <path d="M40 38h280m-280 224h280M52 28v244m256-244v244" stroke="#b6a395" stroke-dasharray="3 5"/>
  <g stroke="#593e35" stroke-width="1.6" stroke-linejoin="round">
    <path fill="url(#wool)" d="m145 58-38 16-40 119 32 12 24-73-5 90h124l-5-90 24 73 32-12-40-119-38-16-35 12z"/>
    <path fill="#62453d" d="m145 58 35 14 35-14-35 77z"/>
    <path fill="#ac8067" d="m143 59-13 36 22 5-8 15 36 31-21-65zm74 0 13 36-22 5 8 15-36 31 21-65z"/>
    <path fill="none" d="M180 146v76m-58-13h118m-102-45h22l-4 20h-22zm62 0h22l4 20h-22zM73 181l30 11m154 0 30-11"/>
    <circle cx="187" cy="153" r="2.6" fill="#5a3a30"/><circle cx="187" cy="174" r="2.6" fill="#5a3a30"/>
  </g>
</svg>`

function sketchBlob(markup) {
  const svg = markup.includes('xmlns=') ? markup : markup.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
  return new Blob([svg], { type: 'image/svg+xml' })
}

function demoProject() {
  const project = createProject()
  project.learner = { code: 'DEMO', alias: '가상 학습자' }
  project.conditions.walkMinutes = 60
  Object.assign(project.brief, {
    impression: '발표할 때 단정하고 전문적인 인상',
    problem: '작품을 들고 장시간 이동해야 함',
    presentation: '테일러드 재킷과 정돈된 실루엣',
    movement: '걷는 동안 바지 밑단과 신발이 간섭하지 않도록 조절',
    designProblem: '발표용 격식과 작품 운반의 편의성 균형',
  })
  Object.assign(project.firstFit, {
    top: '아이보리 셔츠', bottom: '스트레이트 슬랙스', outer: '테일러드 재킷', shoes: '낮은 굽 로퍼',
    accessory: '포트폴리오 백', silhouette: '정돈된 I 실루엣',
    reason: '단정한 어깨선과 낮은 굽으로 발표와 이동을 준비한다.',
    prediction: '오래 걸을 때는 슬랙스 기장을 조금 줄이면 좋겠다.',
    predictionReason: '보폭이 커져도 밑단이 신발에 걸리지 않도록 하기 위해서다.',
    imageId: firstSketchId,
  })
  Object.assign(project.lab, {
    observation: '10분과 60분 추천을 비교하니 LOOK 01의 하의 문구가 달라졌다.',
    changedDetail: '슬랙스 기장이 신발 윗선보다 조금 짧아진다.',
    maintainedDetail: '재킷과 로퍼를 그대로 유지한다.',
    interpretation: '걷는 시간이 길어지면 밑단 간섭을 줄이는 조건을 고려한다.',
    expectedEffect: '작품을 들고 걸을 때 밑단이 신발에 걸릴 가능성이 줄어들 수 있다.',
    needsTest: '작품을 든 상태에서 계단을 오르고 팔을 들어 본다.',
  })
  Object.assign(project.studio, {
    works: [{
      id: 'demo-jacket', type: '겉옷', title: '기존 CLO 쇼트 재킷 · 예시',
      color: '뮤트 브라운', silhouette: '허리선까지 오는 쇼트 실루엣',
      feature: '정돈된 어깨선과 짧은 밑단의 가상 작품 도식',
      tpo: '학교 작품전 발표', imageId: jacketId, permission: true,
    }],
    selectedWorkId: 'demo-jacket',
    replacedItem: '겉옷',
    maintainedReason: '단정한 인상을 위해 셔츠와 로퍼를 유지한다.',
    colorChange: '브라운을 강조색으로 사용한다.',
    silhouetteChange: '상체의 정돈된 어깨선을 유지한다.',
    proportionChange: '재킷 기장을 줄여 하의 비례를 길게 보이게 한다.',
    clientConnection: '발표할 때의 격식은 지키고 작품 운반 동작을 점검한다.',
    mainColor: '#a1978a', accentColor: '#956b56', imageId: revisedSketchId,
  })
  Object.assign(project.review, {
    decision: '수정', decisionReason: '나의 쇼트 재킷을 활용해 전체 비례를 조절했다.',
    consideredCondition: '작품을 들고 60분 이동', modifiedDetail: '쇼트 재킷으로 교체하고 추천의 짧은 슬랙스 기장을 유지',
    expectedEffect: '발표복의 인상을 유지하고 걸을 때 밑단 간섭을 줄인다.',
    needsTest: '팔을 들어 작품을 옮기는 동작',
    peerGood: '짧은 재킷과 슬랙스의 비례가 잘 보인다.',
    peerConsider: '작품을 든 자세에서 재킷 소매의 여유도 확인하면 좋겠다.',
    peerQuestion: '계단을 오를 때에도 하의가 신발에 걸리지 않을까?',
    applyFeedback: '반영', feedbackReason: '발표 자세와 작품 운반 자세를 모두 확인하겠다.',
    finalReflection: '추천은 출발점이었다. 선택한 디자인이 의뢰 조건에 맞는지 동작으로 확인하겠다.',
  })
  return project
}

export function createDemoSession() {
  const workspace = { active: demoProject(), archived: [] }
  // 이미지 업로드도 이 문서 안의 별도 메모리에만 저장합니다.
  const images = new Map([
    [jacketId, sketchBlob(jacketSketch)],
    [firstSketchId, sketchBlob(sketch('classic'))],
    [revisedSketchId, sketchBlob(sketch('smart', 'outfit', true, ['#956b56', '#393438']))],
  ])
  return {
    workspace,
    async getImage(id) { return images.get(id) ?? null },
    async putImage(id, file) { images.set(id, file) },
    saveBoard(completedSteps) { workspace.active.completedSteps = completedSteps },
  }
}
