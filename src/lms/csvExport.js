import { feedbackStatus } from './feedbackStatus.js'
import { learningRecordLabel } from './learningFields.js'

const exportDefinitions = Object.freeze({
  roster: {
    prefix: 'fit-students',
    columns: ['학습자 코드', '표시 이름', '학급', '학년', '학생 번호', '계정 활성화 상태', '등록 일시'],
  },
  progress: {
    prefix: 'fit-progress',
    columns: ['학습자 코드', '표시 이름', '학급', '프로젝트 식별자', '현재 학습 단계', '프로젝트 진행률', '제출 상태', '제출 버전', '평가 상태', '마지막 접속 일시', '마지막 저장 일시', '최종 제출 일시'],
  },
  assessment: {
    prefix: 'fit-assessment',
    columns: ['학습자 코드', '표시 이름', '학급', '학년', '학생 번호', '프로젝트 식별자', '제출 버전', '제출 일시', '평가 상태', '평가 공개 일시', '평가 영역', '영역 배점', '획득 점수', '평가 근거', '총점', '만점', '백분율 환산 점수', '교사 최종 피드백'],
  },
  learning: {
    prefix: 'fit-learning-records',
    columns: ['학습자 코드', '표시 이름', '학급', '프로젝트 식별자', '제출 버전', '학습 단계', '기록 항목', '기록 항목 코드', '기록 내용', '저장 일시'],
  },
  feedback: {
    prefix: 'fit-feedback',
    columns: ['학습자 코드', '표시 이름', '학급', '프로젝트 식별자', '제출 버전', '학습 단계', '피드백 식별자', '피드백 유형', '교사 피드백 내용', '피드백 작성 일시', '학생 읽음 여부', '새로 알게 된 점', '피드백 반영 여부', '수정한 요소', '수정 또는 미반영 이유', '학생 응답 일시', '학생 반영 기록 상태', '재제출 상태', '확인된 재제출 버전', '최신 제출 평가 상태'],
  },
  summary: {
    prefix: 'fit-class-summary',
    columns: ['학습자 코드', '표시 이름', '학급', '학년', '학생 번호', '계정 활성화 상태', '최신 프로젝트 식별자', '현재 학습 단계', '프로젝트 진행률', '제출 상태', '제출 버전', '제출 일시', '피드백 작성 여부', '피드백 반영 여부', '평가 상태', '평가 영역별 획득 점수', '총점', '만점', '백분율 환산 점수', '교사 최종 피드백', '평가 공개 일시', '마지막 접속 일시'],
  },
})

export const exportTypes = Object.keys(exportDefinitions)

export function csvText(headers, rows) {
  const cell = value => {
    const raw = String(value ?? '')
    const typedValue = /^0\d+$/.test(raw) ? '\u200c' + raw : raw
    const protectedValue = /^\s*[\p{Cc}\p{Cf}]|^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(raw) ? "'" + typedValue : typedValue
    return '"' + protectedValue.replaceAll('"', '""') + '"'
  }
  return '\ufeff' + [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n')
}

const kstFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
})

function dateParts(value) {
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return null
  return Object.fromEntries(kstFormatter.formatToParts(parsed).filter(part => part.type !== 'literal').map(part => [part.type, part.value]))
}

export function formatKst(value) {
  const part = dateParts(value)
  return part ? `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}:${part.second}` : ''
}

export function dateStamp(value = new Date()) {
  const part = dateParts(value)
  return part ? `${part.year}${part.month}${part.day}` : ''
}

export function safeFilenamePart(value) {
  return String(value ?? '').trim().replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-').replace(/[. ]+$/g, '').slice(0, 60) || 'class'
}

function recordedNumber(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null
  return Number.isFinite(Number(value)) ? Number(value) : null
}

export const assessmentScore = entry => recordedNumber(entry?.score ?? entry?.level)

export function assessmentMetrics(assessment) {
  const entries = Array.isArray(assessment?.entries) ? assessment.entries : []
  const scores = entries.map(assessmentScore)
  const total = scores.length && scores.every(value => value !== null) ? scores.reduce((sum, value) => sum + value, 0) : null
  const maximum = entries.length ? entries.reduce((sum, entry) => sum + (Number(entry.points) || 0), 0) : null
  return {
    total: recordedNumber(assessment?.totalScore) ?? total,
    maximum: recordedNumber(assessment?.maxScore) ?? maximum,
    percentage: recordedNumber(assessment?.percentage)
      ?? (total !== null && maximum ? Math.round(total / maximum * 10000) / 100 : null),
  }
}

const booleanName = value => value === true ? '예' : value === false ? '아니오' : ''
const value = input => input ?? ''

export function rowsForExport(type, payload) {
  const records = Array.isArray(payload?.records) ? payload.records : []
  switch (type) {
    case 'roster':
      return records.map(row => [row.studentCode, row.alias, row.className, row.grade, row.number, row.active ? '활성' : '비활성', formatKst(row.createdAt)])
    case 'progress':
      return records.map(row => [row.studentCode, row.alias, row.className, row.projectId, row.stageName, value(row.progress), row.statusName, value(row.submissionVersion), row.assessmentStatus, formatKst(row.lastAccessAt), formatKst(row.updatedAt), formatKst(row.submittedAt)])
    case 'assessment':
      return records.flatMap(row => {
        const assessment = row.assessment?.published === true ? row.assessment : null
        const metrics = assessmentMetrics(assessment)
        const base = [row.studentCode, row.alias, row.className, row.grade, row.number, row.projectId, value(row.submissionVersion), formatKst(row.submittedAt), row.assessmentStatus, formatKst(assessment?.publishedAt)]
        const tail = [value(metrics.total), value(metrics.maximum), value(metrics.percentage), assessment?.finalFeedback ?? '']
        if (!assessment?.entries?.length) return [[...base, '', '', '', '', ...tail]]
        return assessment.entries.map(entry => [...base, entry.label, value(entry.points), value(assessmentScore(entry)), entry.rationale, ...tail])
      })
    case 'learning':
      return records.map(row => [row.studentCode, row.alias, row.className, row.projectId, value(row.submissionVersion), row.stageName,
        learningRecordLabel(row.stageName, row.item), row.item, value(row.content), formatKst(row.savedAt)])
    case 'feedback':
      return records.map(row => {
        const status = feedbackStatus(row)
        return [row.studentCode, row.alias, row.className, row.projectId, value(row.submissionVersion), row.stageName, row.feedbackId,
          row.feedbackType, row.feedbackText, formatKst(row.createdAt), status.read, row.response?.insight ?? '', row.response?.adoption ?? '',
          row.response?.change ?? '', row.response?.reason ?? '', formatKst(row.response?.updatedAt), status.response, status.resubmission,
          status.resubmittedVersion, status.assessment]
      })
    case 'summary':
      return records.map(row => {
        const assessment = row.assessment?.published === true && row.assessment.submissionVersion === row.submissionVersion ? row.assessment : null
        const metrics = assessmentMetrics(assessment)
        const scores = assessment?.entries?.map(entry => `${entry.label}: ${assessmentScore(entry) ?? ''}/${entry.points}`).join(' | ') ?? ''
        return [row.studentCode, row.alias, row.className, row.grade, row.number, row.active ? '활성' : '비활성', row.projectId, row.stageName, value(row.progress), row.statusName, value(row.submissionVersion), formatKst(row.submittedAt), booleanName(row.hasFeedback), row.hasResponse ? '반영 기록 있음' : row.hasFeedback ? '반영 기록 미작성' : '', row.assessmentStatus, scores, value(metrics.total), value(metrics.maximum), value(metrics.percentage), assessment?.finalFeedback ?? '', formatKst(assessment?.publishedAt), formatKst(row.lastAccessAt)]
      })
    default:
      throw new Error('지원하지 않는 CSV 유형입니다.')
  }
}

export function exportDefinition(type) {
  const definition = exportDefinitions[type]
  if (!definition) throw new Error('지원하지 않는 CSV 유형입니다.')
  return definition
}

export async function fetchClassExport(request, scope) {
  try {
    return await request('classes.export', scope, { timeout: 55000 })
  } catch (error) {
    const { studentUids } = scope
    if (error.status !== 413 || !studentUids || studentUids.length <= 1) throw error
    const middle = Math.ceil(studentUids.length / 2)
    const first = await fetchClassExport(request, { ...scope, studentUids: studentUids.slice(0, middle) })
    const second = await fetchClassExport(request, { ...scope, studentUids: studentUids.slice(middle) })
    return { className: first.className, records: [...first.records, ...second.records] }
  }
}

export function downloadExport(type, payload, now = new Date()) {
  const definition = exportDefinition(type)
  const rows = rowsForExport(type, payload)
  const url = URL.createObjectURL(new Blob([csvText(definition.columns, rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${definition.prefix}_${safeFilenamePart(payload.className)}_${dateStamp(now)}.csv`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return rows.length
}
