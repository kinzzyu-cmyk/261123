import { DEFAULT_CONDITIONS } from './recommendation.js'

export const SCENARIOS = Object.freeze([
  Object.freeze({
    id: 'presentation',
    number: '01',
    english: 'PROFESSIONAL PRESENTATION',
    korean: '학교 작품전 발표',
    situation: '학교 작품전에서 자신의 디자인 작품을 발표하고 작품을 운반해야 하는 상황',
    requirements: ['전문성', '단정함', '활동성'],
    question: '전문적인 발표복의 인상을 유지하면서 이동과 작품 운반에 필요한 활동성을 어떻게 확보할 수 있을까?',
    quote: '무대에서는 단정하고 전문적으로 보이고 싶어요. 작품을 들고 이동할 때도 불편하지 않은 옷이 필요해요.',
    conditions: Object.freeze({ ...DEFAULT_CONDITIONS }),
  }),
  Object.freeze({
    id: 'interview',
    number: '02',
    english: 'CAREER INTERVIEW',
    korean: '패션기업 현장실습 면접',
    situation: '대중교통으로 이동해 패션기업 현장실습 면접에 참여하고 포트폴리오를 발표하는 상황',
    requirements: ['신뢰감', '단정함', '개성'],
    question: '면접에 적합한 단정한 인상을 유지하면서 패션디자인 전공자로서의 개성을 어떻게 표현할 수 있을까?',
    quote: '면접에 어울리는 신뢰감은 지키되, 포트폴리오를 설명할 때 전공자로서의 개성도 보여 주고 싶어요.',
    conditions: Object.freeze({ purpose: '면접', weather: '선선한 날', activity: '발표 및 짧은 이동', walkMinutes: 30, fit: '레귤러핏', color: '모노톤' }),
  }),
  Object.freeze({
    id: 'field-trip',
    number: '03',
    english: 'CREATIVE FIELD TRIP',
    korean: '패션 전시회 및 디자인 탐방',
    situation: '패션 전시회와 디자인 공간을 방문하며 장시간 이동하고 디자인 자료를 수집하는 상황',
    requirements: ['활동성', '실용성', '창의성'],
    question: '장시간 이동에도 편안하면서 패션 전공자로서 감각적인 스타일을 어떻게 연출할 수 있을까?',
    quote: '오래 걷고 자료를 수집하기 편하면서도 패션 전공자의 감각이 드러나는 스타일을 입고 싶어요.',
    conditions: Object.freeze({ purpose: '전시회 관람', weather: '선선한 날', activity: '장시간 이동', walkMinutes: 60, fit: '릴랙스핏', color: '포인트 컬러' }),
  }),
])

const byId = new Map(SCENARIOS.map(item => [item.id, item]))
const byPurpose = new Map(SCENARIOS.map(item => [item.conditions.purpose, item]))

export const scenarioById = id => byId.get(id) ?? SCENARIOS[0]

// Older projects have no scenario field. Their original purpose is the school exhibition,
// so an unknown or missing purpose deliberately falls back to scenario 01.
export const scenarioForConditions = conditions => byPurpose.get(conditions?.purpose) ?? SCENARIOS[0]
export const scenarioForProject = project => scenarioForConditions(project?.conditions)

export function scenarioConditions(id) {
  return { ...scenarioById(id).conditions }
}
