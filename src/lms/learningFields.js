import { briefFields, conditionLabels, labFields, peerFields, slots, studioFields } from '../fitViews.js'
import { firstDesignFields } from '../portfolio.js'

const group = (label, fields) => ({ label, fields })
const colors = { mainColor: '주조색', accentColor: '강조색' }
const prediction = { prediction: '예상 변화', predictionReason: '예측 이유' }
const conditions = { ...conditionLabels, walkMinutes: '걷는 시간(분)' }
const look = {
  id: '추천 식별자', number: '룩 번호', name: '룩 이름', korean: '스타일 설명', tone: '스타일 유형',
  items: group('의복 구성', slots), colors: '배색', silhouette: '실루엣', reason: '추천 근거',
  activityNote: '활동 조건에서 확인할 점', editable: '수정해 볼 디자인 요소',
}
const comparisonRow = {
  key: '비교 항목 코드', label: '비교 항목', a: '조건 A', b: '조건 B', changed: '변화 여부',
}
const labComparison = {
  a: group('조건 A 추천', look), b: group('조건 B 추천', look),
  rows: group('의복 비교 항목', comparisonRow), styleRows: group('배색·실루엣 비교 항목', comparisonRow),
  controlled: '통제 조건 충족 여부', uncontrolled: '통제되지 않은 조건', walkChanged: '걷는 시간 변화 여부',
}
const labInputs = { a: group('조건 A', conditions), b: group('조건 B', conditions), selectedLook: '실험 기준 코디' }
const work = {
  id: '작품 식별자', title: '작품명', type: '품목', color: '색상', silhouette: '실루엣',
  feature: '디테일', tpo: '활용 상황', imageId: '작품 이미지 참조', permission: '작품 사용 허락',
}
const stageFields = {
  '수업 시작': { currentStage: '현재 학습 단계' },
  'DESIGN BRIEF': briefFields,
  'MY FIRST FIT': {
    firstFit: group('최초 코디', { ...firstDesignFields, ...colors, ...prediction, imageId: '최초 코디 이미지 참조' }),
    savedPrediction: group('저장한 사전 예측', prediction),
  },
  'FIT RECOMMENDATION': {
    conditions: group('입력 조건', conditions), recommendedConditions: group('추천에 사용한 조건', conditions),
    recommendationGenerated: '추천 생성 여부', selectedLook: '선택한 기준 코디',
    recommendations: group('시스템 추천', look), ruleVersion: '추천 규칙 버전',
  },
  'FIT LAB': {
    ...labInputs, unlocked: '확장 실험 편집 여부', ...labFields,
    history: group('실험', {
      ...labInputs, timestamp: '실험 저장 일시', mode: '실험 모드', ruleVersion: '추천 규칙 버전',
      prediction: group('사전 예측', prediction), observation: group('관찰 기록', labFields),
      interpretation: group('해석 기록', labFields), notes: group('관찰·해석 기록', labFields),
      comparison: group('A/B 비교 결과', labComparison),
    }),
  },
  'MY DESIGN STUDIO': {
    ...studioFields, ...colors, works: group('자작 의상', work), replacements: group('교체 작품', slots),
    selectedLook: '선택한 기준 코디', replacementSlot: '선택한 교체 품목', selectedWorkId: '선택한 작품 식별자',
    imageId: '수정 후 도식화 이미지 참조', before: group('수정 전 시스템 추천', slots), after: group('수정 후 학생 디자인', slots),
  },
  'DESIGN REVIEW': {
    decision: '추천에 대한 나의 판단', decisionReason: '선택한 이유', consideredCondition: '고려한 조건',
    modifiedDetail: '수정한 디테일', expectedEffect: '기대 효과', needsTest: '실제 착용으로 확인할 부분',
    ...peerFields, pitch: '발표에 사용할 핵심 문장', finalReflection: '최종 디자인 성찰',
  },
  'MY STYLE BOARD': { completed: '보드 저장 완료 여부', complete: '보드 저장 완료 여부', experiment: '보드에 사용한 저장 실험 일시' },
}

export function learningRecordLabel(stageName, path) {
  let fields = stageFields[stageName?.split(' · ')[0]]
  const labels = []
  for (const part of String(path ?? '').split('.')) {
    const token = /^(\w+)(?:\[(\d+)\])?$/.exec(part)
    if (!token || !fields || !Object.hasOwn(fields, token[1])) return path
    const field = fields[token[1]]
    const label = field.label ?? field
    const index = token[2]
    labels.push(index === undefined ? label : `${label} ${Number(index) + 1}`)
    fields = field.fields
  }
  return labels.join(' · ')
}
