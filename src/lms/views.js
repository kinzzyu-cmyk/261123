import { card, escape, label, list, select, routes, briefFields, studioFields } from '../fitViews.js'
import { firstFit, historyView, outfitComparison, recommendationBase, styleBoard, teacherEvidence } from '../portfolio.js'
import { assessmentMetrics, assessmentScore, csvText, downloadExport, fetchClassExport } from './csvExport.js'
import { printPortfolio } from '../printPortfolio.js'
import { feedbackForVersions, submissionLabel, versionComparison } from './versionComparison.js'
import { feedbackStatus } from './feedbackStatus.js'
import { canAssessSubmission, rubricFromAssessment, rubricPointTotal } from './assessment.js'
import { scenarioForProject } from '../scenarios.js'

export { csvText } from './csvExport.js'

const statuses = {
  not_started: '미시작', in_progress: '진행 중', submitted: '제출', revision_requested: '수정 요청',
  resubmitted: '재제출', completed: '평가 완료',
}
export const statusName = value => statuses[value] ?? '미시작'
export const stageName = value => routes.find(item => item[0] === value)?.[2] ?? '수업 시작'
const date = value => value ? new Date(value).toLocaleString('ko-KR') : '—'
const feedbackTypes = ['칭찬 및 강점', '추가 탐구 질문', '디자인 개선 제안', '수정 요청', '최종 종합 피드백']
const stageOptions = routes.slice(0, 8).map(([id, , name]) => [id, name])
const action = (name, command, value = '') => `<button type="button" class="button" data-lms-action="${command}" data-value="${escape(value)}">${name}</button>`
const form = (name, contents, submit) => `<form data-lms-form="${name}">${contents}<button type="submit" class="button primary">${submit}</button></form>`
const input = (name, title, value = '', required = false) => label(title, `<input name="${name}" value="${escape(value)}"${required ? ' required' : ''}>`)
const area = (name, title, value = '', required = false) => label(title, `<textarea name="${name}" rows="3"${required ? ' required' : ''}>${escape(value)}</textarea>`)
const option = (name, title, values, active) => label(title, select(values, active, `name="${name}"`))
const check = (name, title, value = false) => `<label class="check"><input type="checkbox" name="${name}"${value ? ' checked' : ''}>${title}</label>`

export function loginPanel({ state, teacher = false, retry = false } = {}) {
  const preview = state === 'preview'
  const disabled = preview || ['unconfigured', 'loading'].includes(state) ? ' disabled' : ''
  const info = preview ? '배포 미리보기에서는 학교 계정으로 로그인할 수 없습니다. 예시 데모에서 학습 흐름을 확인하세요.'
    : state === 'unconfigured' ? 'Firebase 웹 설정과 학교 학습 서버가 필요합니다. 공개 데모는 홈에서 바로 체험할 수 있습니다.'
    : state === 'loading' ? '로그인 환경을 확인하고 있습니다.'
      : teacher ? '오늘의 핏 교사로 승인된 Google 계정을 사용하세요.' : '담당 교사가 발급한 학습자 코드와 12자리 PIN을 입력하세요.'
  return card(teacher ? 'TEACHER LOGIN · 교사 로그인' : 'STUDENT LOGIN · 학생 로그인', `<p class="notice">${info}</p>
    ${teacher ? `<button id="teacher-login-panel" class="button primary" type="button"${disabled}>Google 계정으로 로그인</button>` :
      `<form id="student-login-form">
      ${label('학습자 코드', `<input name="code" placeholder="FIT-XXXX" autocomplete="username" autocapitalize="characters" maxlength="32" required${preview ? ' disabled' : ''}>`)}
      ${label('개인 인증 PIN', `<input name="pin" type="password" inputmode="numeric" autocomplete="current-password" pattern="[0-9]{12}" maxlength="12" required${preview ? ' disabled' : ''}>`)}
      <button class="button primary" type="submit"${disabled}>학생 로그인</button>
      </form>`}
    <p id="lms-login-error" class="lms-error" role="alert"></p>
    ${retry ? '<button id="lms-session-retry" class="button" type="button">인증 확인 다시 시도</button>' : ''}
    <p><a href="?demo=1#brief">로그인 없이 예시 데모 체험하기</a></p>`, 'lms-login')
}

function csvRow(line) {
  const cells = []
  let cell = '', quoted = false
  for (let index = 0; index < line.length; index++) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') { cell += '"'; index++ }
      else quoted = !quoted
    } else if (char === ',' && !quoted) { cells.push(cell.trim()); cell = '' }
    else cell += char
  }
  cells.push(cell.trim())
  return cells
}

export function parseStudentCsv(source) {
  const rows = String(source ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim()).map(csvRow)
  if (!rows.length) return []
  const header = rows[0].map(value => value.toLowerCase().replaceAll(/[_\s-]/g, ''))
  const codeIndex = header.findIndex(value => ['studentcode', 'code', '학습자코드', '학생코드'].includes(value))
  const aliasIndex = header.findIndex(value => ['displayname', 'alias', 'name', '표시이름', '별명', '이름'].includes(value))
  const hasHeader = codeIndex >= 0 && aliasIndex >= 0
  return rows.slice(hasHeader ? 1 : 0).map(cells => hasHeader ? {
    code: cells[codeIndex] ?? '', alias: cells[aliasIndex] ?? '',
    grade: cells[header.findIndex(value => ['grade', '학년'].includes(value))] || '2',
    number: cells[header.findIndex(value => ['number', 'studentnumber', '번호', '학생번호'].includes(value))] || '',
  } : { code: cells[0] ?? '', alias: cells[1] ?? '', grade: cells[2] || '2', number: cells[3] ?? '' })
}
function download(name, columns, rows) {
  const url = URL.createObjectURL(new Blob([csvText(columns, rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function assessmentView(result) {
  if (!result) return '<p class="muted">공개된 평가가 없습니다.</p>'
  const metrics = assessmentMetrics(result)
  return `<p><strong>평가 대상 제출 버전 ${escape(result.submissionVersion)}</strong> · 공개 ${escape(date(result.publishedAt))}</p>
    <div class="table-wrap"><table><thead><tr><th>평가 영역</th><th>획득 점수</th><th>만점</th><th>교사 평가 근거</th></tr></thead><tbody>${result.entries.map(item =>
      `<tr><th>${escape(item.label)}</th><td>${escape(assessmentScore(item))}</td><td>${escape(item.points)}</td><td class="lms-prose">${escape(item.rationale)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th>총점</th><td>${escape(metrics.total)}</td><td>${escape(metrics.maximum)}</td><td>${escape(metrics.percentage)}%</td></tr></tfoot></table></div>
    <h3>교사 최종 피드백</h3><p class="lms-prose">${escape(result.finalFeedback) || '<span class="muted">미기록</span>'}</p>`
}

function feedbackCard(item, student = false, readOnly = false) {
  const status = feedbackStatus(item)
  const resubmission = status.resubmittedVersion ? `${status.resubmission} (Version ${status.resubmittedVersion})` : status.resubmission
  return `<article class="card lms-feedback">
    <p class="eyebrow">${stageName(item.stageId)} · ${escape(item.feedbackType)} · ${escape(date(item.updatedAt))}</p>
    <h3>${escape(item.title)}</h3><p class="lms-prose">${escape(item.feedbackText)}</p>
    <p class="lms-feedback-state">${escape([status.read, status.response, resubmission, status.assessment].join(' · '))}</p>
    ${item.response ? list(item.response, { insight: '새로 알게 된 점', adoption: '반영 여부', change: '수정한 요소', reason: '수정·미반영 이유' }) : ''}
    ${item.response?.imageId ? `<img class="asset" data-image="${escape(item.response.imageId)}" alt="피드백 반영 후 학생 작품" hidden>` : ''}
    ${student ? `${action('읽음 처리 후 학습 단계로 이동', 'feedback-open', item.id)}
    <details><summary>피드백 반영 기록 작성</summary>
      <form data-lms-form="feedback-respond" data-value="${escape(item.id)}">
      ${area('insight', '새롭게 알게 된 점', item.response?.insight, true)}
      ${option('adoption', '반영 여부', ['반영', '일부 반영', '미반영'], item.response?.adoption)}
      ${area('change', '수정한 디자인 요소', item.response?.change)}
      ${area('reason', '수정한 이유 또는 반영하지 않은 이유', item.response?.reason, true)}
      ${label('수정 후 이미지 · 선택', '<input type="file" name="responseImage" accept="image/jpeg,image/png,image/webp">')}
      <button type="submit" class="button primary">응답 저장</button></form></details>` :
      readOnly ? '' : `${action('수정 이력 보기', 'feedback-history', item.id)} ${action('피드백 수정', 'feedback-edit', item.id)}`}
  </article>`
}

export function mountStudent(root, { detail, api, openProject, refresh, upload, image, notice }) {
  const projectId = detail.project.id
  const kind = root.dataset.kind
  if (kind === 'records') {
    api('projects.list').then(records => {
      if (!root.isConnected) return
      root.innerHTML = card('저장된 학습 프로젝트', records.length ? `<ul class="lms-list">${records
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map(p =>
          `<li><div><strong>${stageName(p.currentStage)}</strong><p>${statusName(p.status)} · ${escape(p.progress)}% · ${escape(date(p.updatedAt))}</p></div>
          ${action(p.id === projectId ? '현재 프로젝트 이어하기' : '이 프로젝트 열기', 'open-project', p.id)}</li>`).join('')}</ul>` : '<p>저장된 기록이 없습니다.</p>')
    }).catch(error => { if (root.isConnected) root.textContent = error.message })
  } else {
    root.innerHTML = `<div class="lms-actions">${action('새 피드백 확인', 'refresh-feedback')}</div>
    <div class="lms-stack">${detail.feedback.map(item => feedbackCard(item, true)).join('') || '<p>도착한 교사 피드백이 없습니다.</p>'}</div>
    ${card('공개된 평가 결과', assessmentView(detail.assessment), 'section-gap')}`
    image(root, projectId)
  }
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-lms-action]')
    if (!button) return
    const { lmsAction, value } = button.dataset
    button.disabled = true
    try {
      if (lmsAction === 'open-project') await openProject(value)
      if (lmsAction === 'refresh-feedback') await refresh()
      if (lmsAction === 'feedback-open') {
        await api('feedback.read', { projectId, feedbackId: value })
        const item = detail.feedback.find(entry => entry.id === value)
        if (root.isConnected) location.hash = item?.stageId ?? 'review'
        await refresh()
      }
    } catch (error) { notice(error.message) }
    finally { button.disabled = false }
  })
  root.addEventListener('submit', async event => {
    event.preventDefault()
    const target = event.target
    const data = Object.fromEntries(new FormData(target))
    const feedbackId = target.dataset.value
    const submit = target.querySelector('[type="submit"]')
    submit.disabled = true
    try {
      const previous = detail.feedback.find(item => item.id === feedbackId)?.response?.imageId ?? ''
      const imageId = data.responseImage?.size ? await upload(data.responseImage) : previous
      await api('feedback.respond', {
        projectId, feedbackId, imageId, insight: data.insight, adoption: data.adoption, change: data.change, reason: data.reason,
      })
      await refresh()
      notice('피드백 반영 기록을 저장했습니다.')
    } catch (error) { notice(error.message) }
    finally { submit.disabled = false }
  })
}

const panes = [
  ['overview', 'OVERVIEW', '전체 학습 현황'], ['students', 'STUDENT MANAGEMENT', '학생 관리'],
  ['records', 'LEARNING RECORDS', '학습 과정'], ['feedback', 'FEEDBACK CENTER', '피드백 관리'],
  ['assessment', 'ASSESSMENT', '과정 평가'], ['gallery', 'STYLE GALLERY', '작품 갤러리'], ['export', 'DATA EXPORT', 'CSV 내보내기'],
]
const tabOptions = [...stageOptions.slice(1), ['versions', '수정 및 제출 이력']]
function projectTable(students, projects, assessment = false) {
  return `<div class="table-wrap"><table><thead><tr><th>학습자 코드</th><th>별명</th><th>진행률</th><th>상태</th><th>${assessment ? '개별 평가' : '기록'}</th></tr></thead><tbody>
  ${students.map(student => {
    const project = projects.find(row => row.id === student.activeProjectId)
    const progress = project?.progress ?? 0
    return `<tr><th scope="row">${escape(student.studentCode)}</th><td>${escape(student.alias || '—')}</td>
       <td><progress aria-label="학습 진행률" max="100" value="${progress}"></progress> ${progress}%</td>
       <td>${statusName(project?.status)}${student.active ? '' : ' · 비활성'}</td>
       <td>${assessment ? action('학생 평가 열기', 'assessment-student', student.uid)
         : project ? action('학습 과정 열기', 'record', project.id) : '—'}</td></tr>`
  }).join('')}</tbody></table></div>`
}

function versionHistory(detail, comparison) {
  const { versions } = detail
  if (!versions.length) return '<p>제출 기록이 없습니다.</p>'
  const choices = versions.map(record => [record.id, `${submissionLabel(record)} · ${date(record.submittedAt)}`])
  if (versions.length === 1) return `<p>${escape(choices[0][1])}</p><p>두 번째 제출부터 버전을 비교할 수 있습니다.</p>`
  let results = ''
  if (comparison) {
    const [before, after] = comparison
    const feedback = feedbackForVersions(detail.feedback, before, after).map(item => {
      const version = item.submissionVersion
      const label = version == null ? '제출 버전 미기록' : Number(version) === 0 ? '제출 전 피드백' : `Version ${version} 당시 작성`
      return `<div><p class="eyebrow version-feedback-version">${escape(label)}</p>${feedbackCard(item, false, true)}</div>`
    }).join('')
    results = `<div data-version-results>${versionComparison(before, after, `<section class="version-feedback"><h4>교사 피드백 및 학생 반영 기록</h4>
      ${feedback ? '<p class="muted">현재 저장된 피드백과 연결된 학생 응답입니다.</p>' : ''}
      <div class="lms-stack">${feedback || '<p>선택한 기간에 표시할 피드백이 없습니다.</p>'}</div></section>`)}</div>
      <dialog class="version-dialog" aria-labelledby="version-comparison-title">
        <div class="version-dialog-bar"><button type="button" class="button" data-version-close autofocus>전체 화면 닫기</button></div>
      </dialog>`
  }
  return form('version-compare',
    option('before', '비교 전', choices, comparison?.[0]?.id ?? versions[0].id) +
    option('after', '비교 후', choices, comparison?.[1]?.id ?? versions.at(-1).id), '버전 비교') + results
}

function wireVersionComparison(root) {
  const host = root.querySelector('[data-version-results]')
  if (!host) return
  const comparison = host.querySelector('.version-comparison')
  const dialog = root.querySelector('.version-dialog')
  const expand = comparison.querySelector('[data-version-expand]')
  const filters = [...comparison.querySelectorAll('[data-version-filter]')]
  const groups = [...comparison.querySelectorAll('[data-version-stage]')]
  const empty = comparison.querySelector('[data-version-empty]')
  for (const filter of filters) filter.addEventListener('click', () => {
    const changesOnly = filter.dataset.versionFilter === 'changed'
    for (const option of filters) option.setAttribute('aria-pressed', String(option === filter))
    for (const group of groups) {
      const rows = [...group.querySelectorAll('[data-version-status]')]
      for (const row of rows) row.hidden = changesOnly && row.dataset.versionStatus === 'unchanged'
      group.hidden = changesOnly && rows.every(row => row.hidden)
    }
    empty.hidden = !changesOnly || groups.some(group => !group.hidden)
  })
  expand.addEventListener('click', () => {
    dialog.append(comparison)
    dialog.showModal()
  })
  dialog.querySelector('[data-version-close]').addEventListener('click', () => dialog.close())
  dialog.addEventListener('close', () => {
    host.append(comparison)
    expand.focus()
  })
}

function stageView(detail, stage, comparison) {
  const { draft, stageData } = detail
  switch (stage) {
    case 'brief': return card('의뢰 조건 분석', `<p class="notice"><strong>디자인 의뢰</strong> · ${escape(scenarioForProject(draft).korean)}</p>` + list(draft.brief, briefFields))
    case 'first-fit': return card('최초 코디와 사전 예측', firstFit(draft))
    case 'recommendation':
      return card('입력 조건과 시스템 추천', list(stageData.recommendation?.recommendedConditions ?? draft.conditions, {
        purpose: 'TPO', weather: '날씨', activity: '활동', walkMinutes: '걷는 시간(분)', fit: '핏', color: '색상',
      }) + (stageData.recommendation?.recommendations ?? []).map(look => card(escape(look.number + ' · ' + look.name),
        list(look.items, { top: '상의', bottom: '하의', outer: '겉옷', shoes: '신발', accessory: '액세서리' }) +
        `<p>${escape(look.reason)}</p>`)).join(''))
    case 'lab': return card('A/B 탐구 · 사전 예측, 조건과 해석', historyView(draft.lab.history))
    case 'studio': return outfitComparison(draft, recommendationBase(draft)) + card('재설계 근거', list(draft.studio, studioFields))
    case 'review': return teacherEvidence(draft)
    case 'board': return `<div class="lms-board-print">${styleBoard(comparison?.draft ?? draft)}</div>` + action('인쇄 · PDF 저장', 'print')
    case 'versions': return card('수정·제출 버전', versionHistory(detail, comparison))
    default: return ''
  }
}

export function mountTeacher(root, { api, image, notice }) {
  let groups = [], group = '', data = { students: [], projects: [] }, detail, rubric, compare, editing, edits
  let pane = 'overview', stage = 'brief', feedbackStage = 'brief', search = '', filter = '', credentials = [], gallery = []
  let loading = true, errorText = ''
  let batchText = ''
  let assessedStudent = '', assessmentSelection = null
  const visibleStudents = () => data.students.filter(s => {
    const p = data.projects.find(item => item.id === s.activeProjectId)
    return (!filter || (p?.status ?? 'not_started') === filter) &&
      (s.studentCode + ' ' + s.alias).toLowerCase().includes(search.toLowerCase())
  })
  const byProject = () => detail ? { projectId: detail.project.id } : {}
  function controls() {
    return `<div class="lms-controls">${option('classId', '담당 학급·동아리', [['', '학급 선택'], ...groups.map(g => [g.id, g.name])], group)}
    ${form('search', input('query', '코드 또는 별명 검색', search) + option('status', '제출 상태', [['', '전체'], ...Object.entries(statuses)], filter), '검색')}
    ${group ? action('학급 현황 새로고침', 'refresh-class') : ''}`
      + '</div>'
  }
  function credentialsView() {
    const issued = credentials.filter(item => item.pin)
    return credentials.length ? card(issued.length ? '이번에 발급한 PIN · 이 화면에서만 확인 가능' : '일괄 등록 사전 확인',
      `<ul>${credentials.map(item => `<li>${item.error ? `행 ${escape(item.row)}${item.studentCode ? ` · ${escape(item.studentCode)}` : ''} · ${escape(item.error)}` : `<strong>${escape(item.studentCode)}</strong> · <code>${escape(item.pin)}</code>`}</li>`).join('')}</ul>
      ${issued.length ? `<p class="warning">PIN 파일은 학생에게 개별 전달하고, 배부 후 안전하게 삭제하세요. 일반 학생 목록 CSV에는 PIN이 포함되지 않습니다.</p>${action('초기 로그인 정보 CSV', 'export-credentials')}` : ''}
      ${action('PIN 표시 닫기', 'pin-close')}`, 'lms-credentials') : ''
  }
  function accounts() {
    return `${card('학급·동아리 생성', form('class-create', input('name', '학급·동아리 이름', '', true) + input('prefix', '학급 코드 (영문·숫자)', '', true), '학급 만들기'))}
    ${group ? `<p class="notice">선택한 학급 ID <code>${escape(group)}</code></p><div class="split section-gap">
      ${card('학생 개별 등록', form('student-register', input('code', '학습자 코드 · 비우면 자동 발급') + input('alias', '별명') +
      option('grade', '학년', [1, 2, 3], 2) + input('number', '학생 번호 · 선택'), '계정 발급'))}
      ${card('학생 목록 일괄 등록', form('student-batch', '<p><code>studentCode,displayName</code> CSV 또는 학습자 코드, 별명, 학년, 학생 번호 순서로 최대 50명을 입력합니다. 기존 코드는 먼저 확인하며 한 건도 덮어쓰지 않습니다.</p>' +
      label('CSV 파일 · 선택', '<input type="file" name="studentCsv" accept=".csv,text/csv">') +
      area('students', '학생 목록', batchText, true), '중복 확인 후 계정 일괄 발급'))}</div>
    <ul class="lms-list">${visibleStudents().map(student => `<li><div><strong>${escape(student.studentCode)}</strong> · ${escape(student.alias || '별명 미등록')}
        <p>${escape(student.grade)}학년 · ${student.active ? '활성' : '비활성'} · 등록 ${escape(date(student.createdAt))}</p></div>
        <div class="actions">${action(student.active ? '비활성화' : '활성화', student.active ? 'disable' : 'enable', student.uid)}${action('PIN 재설정', 'reset', student.uid)}</div></li>`).join('')}</ul>` : ''}`
  }
  function overview() {
    const active = visibleStudents().map(s => data.projects.find(p => p.id === s.activeProjectId))
    const total = data.students.length
    const all = data.students.map(s => data.projects.find(p => p.id === s.activeProjectId))
    const counts = [['등록 학생', total], ...Object.entries(statuses).map(([key, title]) =>
      [title, all.filter(p => (p?.status ?? 'not_started') === key).length]),
    ['피드백 대기', all.filter(p => p?.submittedAt && (!p.lastFeedbackAt || p.lastFeedbackAt < p.submittedAt) && p.status !== 'completed').length]]
    return `<div class="lms-metrics">${counts.map(([title, count]) => `<div><strong>${count}</strong><span>${title}</span></div>`).join('')}</div>
      ${active.length ? projectTable(visibleStudents(), data.projects) : '<p>표시할 학생이 없습니다.</p>'}`
  }
  function selectedOverview() {
    return `<div class="lms-record-header"><p class="notice"><strong>${escape(detail.profile.studentCode)} · ${escape(detail.profile.alias || '별명 미등록')}</strong> · ${escape(data.group?.name)} ·
    ${stageName(detail.project.currentStage)} · ${escape(detail.project.progress)}% · ${statusName(detail.project.status)}<br>
    마지막 접속 ${escape(date(detail.project.lastAccessAt))} · 최근 피드백 ${escape(date(detail.project.lastFeedbackAt))}</p>
    ${option('record-project', '학생의 프로젝트', data.projects.filter(p => p.ownerUid === detail.project.ownerUid)
      .map(p => [p.id, `${date(p.createdAt)} · ${statusName(p.status)}`]), detail.project.id)}</div>`
  }
  function feedbackView() {
    return card('학생에게 피드백 작성하기', form('feedback', option('stageId', '학습 단계', stageOptions, editing?.stageId ?? feedbackStage) +
      option('feedbackType', '피드백 유형', feedbackTypes, editing?.feedbackType) + input('title', '제목', editing?.title, true) +
      area('feedbackText', '피드백 내용', editing?.feedbackText, true) +
      check('revisionRequested', '수정 요청 또는 수정 권한 다시 열기', editing?.revisionRequested) +
      check('resubmitRequired', '재제출 필요', editing?.resubmitRequired), editing ? '수정한 피드백 전달하기' : '학생에게 전달하기')) +
      `<div class="lms-stack section-gap">${detail.feedback.map(item => feedbackCard(item)).join('')}</div>` +
      (edits ? card('피드백 수정 이력', edits.map(entry => `<p>${escape(date(entry.supersededAt))} · ${escape(entry.title)}</p><p class="lms-prose">${escape(entry.feedbackText)}</p>`).join('') || '<p>수정 이력이 없습니다.</p>') : '')
  }
  function classRubric() {
    const editor = rubric ? form('rubric', rubric.map((item, i) => `<div class="split">${input(`label${i}`, `영역 ${i + 1} 이름`, item.label, true)}
      ${label(`영역 ${i + 1} 배점`, `<input name="points${i}" type="number" min="1" max="100" step="1" value="${escape(item.points)}" required>`)}</div>`).join('') +
      `<p><strong>총 배점 <output data-lms-rubric-total aria-live="polite">${rubricPointTotal(rubric.map(item => item.points))}</output>점</strong></p>`, '학급 루브릭 저장')
      : '<p>학급 평가 기준을 불러오지 못했습니다. 학급 현황을 새로고침해 주세요.</p>'
    return card('A. 학급 평가 기준 설정', `<p class="notice">${escape(data.group?.name ?? groups.find(item => item.id === group)?.name)}</p>${editor}`)
  }
  function assessmentForm(saved, criteria, version) {
    return `<p class="notice">평가 대상 제출 버전 <strong>${escape(version)}</strong>${saved?.published === true ? ' · 평가 공개됨' : saved ? ' · 평가 초안' : ''}</p>
      <form data-lms-form="assessment">${criteria.map((item, i) => `<fieldset><legend>${escape(item.label)} · ${escape(item.points)}점 배점</legend>
        ${label('획득 점수', `<input name="score${i}" type="number" min="0" max="${item.points}" step="1" value="${escape(assessmentScore(saved?.entries?.[i]) ?? item.points)}" required>`)}
        ${area(`rationale${i}`, '평가 근거', saved?.entries?.[i]?.rationale, true)}</fieldset>`).join('')}
        ${area('finalFeedback', '최종 피드백', saved?.finalFeedback)}
        <div class="actions"><button class="button" type="submit" name="publish" value="false">평가 초안 저장</button>
        <button class="button primary" type="submit" name="publish" value="true">평가 결과 공개</button></div></form>`
  }
  function studentAssessment() {
    const roster = visibleStudents()
    const table = roster.length ? projectTable(roster, data.projects, true)
      : `<p>${data.students.length ? '검색 조건에 맞는 학생이 없습니다.' : '등록된 학생이 없습니다.'}</p>`
    const student = data.students.find(item => item.uid === assessedStudent)
    if (!student) return card('B. 개별 학생 평가', table)
    const projects = data.projects.filter(item => item.ownerUid === student.uid)
    const summary = `<p class="notice"><strong>${escape(student.studentCode)} · ${escape(student.alias || '별명 미등록')}</strong></p>`
    const projectOption = projects.length ? option('assessment-project', '학생의 프로젝트', [['', '프로젝트 선택'], ...projects.map(item =>
      [item.id, `${item.projectTitle || '학습 프로젝트'} · ${date(item.createdAt)} · ${statusName(item.status)}`])], detail?.project.id ?? '') : ''
    let editor = ''
    if (!projects.length || detail?.project.status === 'not_started') editor = '<p>미시작 학생입니다. 평가할 프로젝트가 없습니다.</p>'
    else if (!detail) editor = '<p>평가할 프로젝트를 선택하세요.</p>'
    else if (!detail.versions.length) editor = '<p>아직 제출된 프로젝트가 없습니다. 제출 후 개별 평가를 할 수 있습니다.</p>'
    else {
      const { version, assessment: saved, submission } = assessmentSelection ?? {}
      editor = option('assessment-version', '제출 버전', [['', '제출 버전 선택'], ...detail.versions.map(item =>
        [String(item.version), submissionLabel(item)])], version == null ? '' : String(version))
      if (submission?.draft) editor += `<details><summary>제출 버전 ${version} 학습 기록 · ${escape(scenarioForProject(submission.draft).korean)}</summary>${teacherEvidence(submission.draft)}</details>`
      if (version && version !== detail.project.submissionVersion) {
        editor += `<p>이전 제출 버전의 공개 평가입니다. 최신 제출 버전을 선택하면 평가를 작성할 수 있습니다.</p>${assessmentView(saved)}`
      } else if (!canAssessSubmission(detail.project)) {
        editor += `<p>학생이 제출 또는 재제출한 뒤 평가를 저장하고 공개할 수 있습니다.</p>${saved?.published === true ? assessmentView(saved) : ''}`
      } else {
        const criteria = rubricFromAssessment(saved) ?? rubric
        if (assessmentSelection && criteria) editor += assessmentForm(saved, criteria, version)
      }
    }
    return card('B. 개별 학생 평가', table + `<div class="section-gap" data-assessment-selection tabindex="-1">${summary}${projectOption}${editor}</div>`)
  }
  function exportButtons() {
    const scope = `${escape(data.group?.name ?? '학급 미선택')} · ${visibleStudents().length}명${search ? ` · 검색 “${escape(search)}”` : ''}${filter ? ` · 상태 ${statusName(filter)}` : ' · 전체 상태'}`
    const items = [
      ['전체 학생 목록 CSV', 'export-roster', '코드, 표시 이름, 학급, 학년, 번호, 활성 상태와 등록 일시'],
      ['학습 진행 현황 CSV', 'export-progress', '프로젝트 단계, 진행률, 제출·평가 상태와 주요 저장 일시'],
      ['과정 평가 결과 CSV', 'export-assessment', '공개 평가의 당시 루브릭, 영역별 점수·근거와 총점'],
      ['학생별 학습 기록 CSV', 'export-learning', '학생·프로젝트·제출 버전·학습 단계별 실제 저장 기록'],
      ['피드백 및 반영 기록 CSV', 'export-feedback', '피드백 식별자별 교사 원문과 연결된 학생 응답'],
      ['학급 통합 결과 CSV', 'export-summary', '최신 프로젝트와 같은 제출 버전의 진행·피드백·평가 요약'],
    ]
    return card('데이터 내보내기', `<p class="notice"><strong>다운로드 대상</strong> ${scope}</p>
      <p>과정 평가 결과 CSV는 평가 영역별 상세 분석용이며, 학생별 총점 및 학급 평균 산출에는 학급 통합 결과 CSV를 활용하세요.</p>
      <div class="export-grid">${items.map(([title, command, description]) => `<article class="export-card"><h3>${title}</h3><p>${description}</p>${action('CSV 다운로드', command)}</article>`).join('')}</div>`)
  }
  function display() {
    if (!root.isConnected) return
    let body = ''
    if (loading) body = '<p role="status">Firestore에서 기록을 불러오는 중입니다.</p>'
    else if (errorText && !groups.length) body = '<p>학습 관리 기록을 다시 불러오려면 페이지를 새로고침하세요.</p>'
    else if (pane === 'students') body = accounts()
    else if (!group) body = '<p>담당 학급이 없습니다. 학생 관리에서 학급을 먼저 만드세요.</p>'
    else if (pane === 'overview') body = overview()
    else if (pane === 'assessment') body = `<div class="lms-stack">${classRubric()}${studentAssessment()}</div>`
    else {
      const roster = projectTable(visibleStudents(), data.projects)
      if (pane === 'gallery') body = `<div class="lms-gallery">${gallery.map(item => card(escape(item.studentCode), `${item.imageId ?
        `<img class="asset" data-project="${escape(item.projectId)}" data-image="${escape(item.imageId)}" alt="제출한 스타일 보드의 작품" hidden>` : '<p>작품 이미지 미첨부</p>'}
        ${action('학생 스타일 보드 열기', 'gallery-board', item.projectId)}`)).join('') || '<p>아직 최종 제출 작품이 없습니다.</p>'}</div>`
      else if (!detail) body = (pane === 'export' ? exportButtons() : '<p>학생을 선택하면 학습 과정이 열립니다.</p>') + roster
      else body = `${action('학생 목록으로 돌아가기', 'clear-record')}${selectedOverview()}${
        pane === 'records' ? `<div class="actions lms-tabs" aria-label="학생별 학습 단계">${tabOptions.map(([key, name]) => action(name, 'stage', key)).join('')}</div>
          ${stageView(detail, stage, compare)}${stage !== 'versions' ? action('학생에게 피드백 작성하기', 'new-feedback', stage) : ''}
          ${stage === 'board' ? '' : detail.feedback.filter(item => item.stageId === stage).map(item => feedbackCard(item, false, true)).join('')}` :
        pane === 'feedback' ? feedbackView() : exportButtons()}`
    }
    root.innerHTML = `<div class="actions lms-tabs" aria-label="교사 관리 메뉴">${panes.map(([key, en, ko]) =>
      `<button type="button" class="button${pane === key ? ' primary' : ''}" data-lms-action="pane" data-value="${key}" aria-pressed="${pane === key}"${loading ? ' disabled' : ''}>${en}<span>${ko}</span></button>`).join('')}</div>
      ${controls()}${errorText ? `<p class="warning" role="alert">${escape(errorText)}</p>` : ''}${credentialsView()}${body}`
    wireVersionComparison(root)
    image(root, detail?.project.id)
  }
  async function refreshClass() {
    rubric = null
    if (!group) {
      data = { students: [], projects: [] }
      return
    }
    const scope = { classId: group }
    const requests = [api('classes.records', scope).then(result => { data = result })]
    if (pane === 'assessment') requests.push(api('rubric.get', scope).then(result => { rubric = result }))
    const failure = (await Promise.allSettled(requests)).find(result => result.status === 'rejected')
    if (failure) throw failure.reason
  }
  async function refreshDetail() {
    if (!detail) return
    detail = await api('projects.detail', byProject())
    const index = data.projects.findIndex(project => project.id === detail.project.id)
    if (index >= 0) data.projects[index] = detail.project
  }
  async function openRecord(projectId) {
    detail = await api('projects.detail', { projectId })
    if (pane === 'overview' || pane === 'gallery') pane = 'records'
    compare = null
    editing = null
    edits = null
  }
  async function selectAssessmentVersion(version) {
    assessmentSelection = null
    if (!detail?.versions.some(entry => entry.version === version)) return
    const [{ assessment }, submission] = await Promise.all([
      api('assessments.get', { ...byProject(), submissionVersion: version }),
      api('projects.version', { ...byProject(), version: String(version) }),
    ])
    assessmentSelection = { version, assessment, submission }
  }
  async function openAssessmentProject(projectId) {
    detail = null
    assessmentSelection = null
    if (!data.projects.some(project => project.id === projectId && project.ownerUid === assessedStudent)) return
    await openRecord(projectId)
    await selectAssessmentVersion(detail.project.submissionVersion)
  }
  async function run(operation) {
    if (loading) return
    loading = true
    errorText = ''
    root.querySelectorAll('button, select').forEach(control => { control.disabled = true })
    try { await operation() } catch (error) { errorText = error.message }
    finally { loading = false; display() }
  }
  async function exportData(command) {
    if (command === 'export-credentials') download('fit-initial-credentials', ['학습자 코드', '초기 인증 PIN'], credentials.filter(item => item.pin).map(item => [item.studentCode, item.pin]))
    const types = { 'export-roster': 'roster', 'export-progress': 'progress', 'export-assessment': 'assessment', 'export-learning': 'learning', 'export-feedback': 'feedback', 'export-summary': 'summary' }
    const type = types[command]
    if (!type) return
    const payload = await fetchClassExport(api, { classId: group, type, studentUids: visibleStudents().map(student => student.uid) })
    const count = downloadExport(type, payload)
    notice(`${payload.className} · ${count}행 CSV를 생성했습니다.`)
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-lms-action]')
    if (!button) return
    const { lmsAction: command, value } = button.dataset
    if (command === 'print') {
      const project = compare?.draft ?? detail.draft
      void printPortfolio({
        project,
        context: {
          projectId: detail.project.id, studentCode: detail.profile.studentCode, alias: detail.profile.alias,
          className: data.group?.name, projectTitle: detail.project.projectTitle,
          submissionVersion: compare?.version ?? detail.project.submissionVersion,
          submittedAt: compare?.submittedAt ?? detail.project.submittedAt, status: detail.project.status,
          assessment: detail.assessment?.published === true ? detail.assessment : null, feedback: detail.feedback,
          recommendations: compare?.draft ? undefined : detail.stageData?.recommendation?.recommendations,
        },
        hydrate: image,
      })
      return
    }
    if (command === 'export-credentials') { void exportData(command); return }
    if (command.startsWith('export-')) { void run(() => exportData(command)); return }
    void run(async () => {
      if (command === 'pane') {
        if (pane !== value && value === 'assessment') {
          assessedStudent = ''
          assessmentSelection = null
        }
        pane = value
        credentials = []
        if (pane === 'assessment' && group) rubric = await api('rubric.get', { classId: group })
        if (pane === 'gallery' && group) gallery = await api('classes.gallery', { classId: group })
      }
      if (command === 'refresh-class') {
        const selected = assessmentSelection?.version
        await refreshClass()
        await refreshDetail()
        if (pane === 'assessment' && assessedStudent && detail)
          await selectAssessmentVersion(detail.versions.some(entry => entry.version === selected) ? selected : detail.project.submissionVersion)
        if (pane === 'gallery') gallery = await api('classes.gallery', { classId: group })
      }
      if (command === 'record' || command === 'gallery-board') {
        await openRecord(value)
        stage = command === 'gallery-board' ? 'board' : 'brief'
        if (stage === 'board') compare = await api('projects.version', { ...byProject(), version: String(detail.project.submissionVersion) })
      }
      if (command === 'assessment-student') {
        const student = data.students.find(item => item.uid === value)
        if (!student) return
        assessedStudent = student.uid
        const projects = data.projects.filter(project => project.ownerUid === assessedStudent)
        await openAssessmentProject(projects.find(project => project.id === student.activeProjectId)?.id ?? projects[0]?.id)
      }
      if (command === 'show-board') { pane = 'records'; stage = 'board'; compare = null }
      if (command === 'stage') { stage = value; compare = null }
      if (command === 'clear-record') { detail = null; editing = null; compare = null; edits = null }
      if (command === 'pin-close') credentials = []
      if (['enable', 'disable', 'reset'].includes(command)) {
        if (!window.confirm('선택한 학생 계정 설정을 변경할까요?')) return
        const result = await api('students.manage', { uid: value, operation: command })
        credentials = result.pin ? [result] : []
        await refreshClass()
      }
      if (command === 'new-feedback') { pane = 'feedback'; feedbackStage = value; editing = null }
      if (command === 'feedback-edit') editing = detail.feedback.find(item => item.id === value)
      if (command === 'feedback-history') edits = await api('feedback.history', { ...byProject(), feedbackId: value })
    }).then(() => {
      if (command === 'assessment-student') root.querySelector('[data-assessment-selection]')?.focus()
    })
  })
  root.addEventListener('input', event => {
    const rubricForm = event.target.form
    if (rubricForm?.dataset.lmsForm !== 'rubric' || event.target.type !== 'number') return
    const points = [...rubricForm.querySelectorAll('input[type="number"]')].map(input => input.value)
    rubricForm.querySelector('[data-lms-rubric-total]').value = rubricPointTotal(points)
  })
  root.addEventListener('change', event => {
    if (event.target.name === 'classId') {
      group = event.target.value
      batchText = ''
      detail = null; compare = null; credentials = []; gallery = []; editing = null; edits = null
      assessedStudent = ''; assessmentSelection = null; data = { students: [], projects: [] }
      void run(async () => {
        await refreshClass()
        if (pane === 'gallery' && group) gallery = await api('classes.gallery', { classId: group })
      })
    }
    if (event.target.name === 'record-project') void run(() => openRecord(event.target.value))
    if (event.target.name === 'assessment-project') void run(() => openAssessmentProject(event.target.value))
    if (event.target.name === 'assessment-version') void run(() => selectAssessmentVersion(Number(event.target.value)))
    if (event.target.name === 'studentCsv' && event.target.files?.[0]) {
      void event.target.files[0].text().then(value => {
        const target = event.target.form?.elements.students
        if (target) target.value = value
      }).catch(() => { notice('CSV 파일을 읽지 못했습니다.') })
    }
  })
  root.addEventListener('submit', event => {
    event.preventDefault()
    const target = event.target
    const values = Object.fromEntries(new FormData(target, event.submitter))
    void run(async () => {
      switch (target.dataset.lmsForm) {
        case 'search': search = values.query; filter = values.status; break
        case 'class-create': {
          const result = await api('classes.create', values)
          groups = await api('classes.list'); group = result.id; batchText = ''; detail = null; await refreshClass(); break
        }
        case 'student-register':
        case 'student-batch': {
          const bulk = target.dataset.lmsForm === 'student-batch'
          if (bulk) batchText = values.students
          const students = bulk ? parseStudentCsv(batchText) : [values]
          if (bulk) {
            const checked = await api('students.check', { classId: group, students })
            if (checked.results.some(item => !item.available)) { credentials = checked.results.filter(item => item.error); break }
          }
          credentials = (await api('students.register', { classId: group, students })).results
          if (bulk && credentials.some(item => item.pin)) batchText = ''
          await refreshClass(); break
        }
        case 'version-compare':
          if (!values.before || !values.after || values.before === values.after) throw new Error('서로 다른 제출 버전을 선택하세요.')
          compare = await Promise.all([values.before, values.after].map(async version =>
            ({ ...await api('projects.version', { ...byProject(), version }), id: version })))
          break
        case 'feedback':
          await api('feedback.write', { ...byProject(), ...values, feedbackId: editing?.id,
            revisionRequested: values.revisionRequested === 'on', resubmitRequired: values.resubmitRequired === 'on' })
          editing = null; edits = null; await refreshDetail()
          notice('피드백을 전달했습니다.'); break
        case 'rubric':
          rubric = await api('rubric.save', { classId: group, rubric: rubric.map((_, i) => ({ label: values[`label${i}`], points: Number(values[`points${i}`]) })) })
          notice('학급 루브릭을 저장했습니다.')
          break
        case 'assessment': {
          const version = assessmentSelection?.version
          const criteria = rubricFromAssessment(assessmentSelection?.assessment) ?? rubric
          if (version !== detail?.project.submissionVersion || !canAssessSubmission(detail?.project) || !criteria) return
          await api('assessments.write', { ...byProject(), submissionVersion: version, expectedRubric: criteria, levels: criteria.map((_, i) => ({
            score: Number(values[`score${i}`]), rationale: values[`rationale${i}`],
          })), finalFeedback: values.finalFeedback, publish: values.publish === 'true' })
          await refreshDetail()
          await selectAssessmentVersion(version)
          notice(values.publish === 'true' ? '평가를 공개했습니다.' : '평가 초안을 저장했습니다.')
          break
        }
      }
    })
  })
  display()
  void (async () => {
    try { groups = await api('classes.list'); group = groups[0]?.id ?? ''; await refreshClass() }
    catch (error) { errorText = error.message }
    finally { loading = false; display() }
  })()
}
