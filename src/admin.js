import './style.css'
import './admin.css'
import { onAuthStateChanged } from 'firebase/auth'
import { auth, isFirebaseConfigured } from './firebaseConfig.js'
import { hasConfiguredAdmins, isAdminUser } from './adminAccess.js'

const KOREA_TIME_ZONE = 'Asia/Seoul'

const state = {
  activities: [],
  selectedDates: new Set(),
  selectedActivityId: null,
  pendingDeleteId: null,
  currentDrawingUrl: null,
  drawingRequestId: 0,
  hasLoadedOnce: false,
}

const accessCheck = document.querySelector('#teacher-access-check')
const dashboard = document.querySelector('#teacher-dashboard')
const teacherUserPhoto = document.querySelector('#teacher-user-photo')
const teacherUserInitial = document.querySelector('#teacher-user-initial')
const teacherUserName = document.querySelector('#teacher-user-name')
const teacherUserEmail = document.querySelector('#teacher-user-email')
const refreshButton = document.querySelector('#refresh-dashboard')
const toggleAllDatesButton = document.querySelector('#toggle-all-dates')
const dateFilterList = document.querySelector('#date-filter-list')
const recordList = document.querySelector('#record-list')
const recordCount = document.querySelector('#record-count')
const activityMeta = document.querySelector('#activity-meta')
const selectedStudentName = document.querySelector('#selected-student-name')
const selectedActivityTime = document.querySelector('#selected-activity-time')
const conversationEmpty = document.querySelector('#conversation-empty')
const conversationContent = document.querySelector('#conversation-content')
const durationSummary = document.querySelector('#duration-summary')
const conversationList = document.querySelector('#conversation-list')
const drawingEmpty = document.querySelector('#drawing-empty')
const drawingContent = document.querySelector('#drawing-content')
const drawingLoading = document.querySelector('#drawing-loading')
const drawingError = document.querySelector('#drawing-error')
const drawingFigure = document.querySelector('#drawing-figure')
const studentDrawing = document.querySelector('#student-drawing')
const drawingCaption = document.querySelector('#drawing-caption')
const retryDrawingButton = document.querySelector('#retry-drawing')
const deleteSelectedButton = document.querySelector('#delete-selected')
const deleteDialog = document.querySelector('#delete-dialog')
const deleteRecordName = document.querySelector('#delete-record-name')
const confirmDeleteButton = document.querySelector('#confirm-delete')
const dashboardToast = document.querySelector('#dashboard-toast')

const fullDateFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: KOREA_TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
})

const shortDateFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: KOREA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const timeFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: KOREA_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

let dataServicePromise = null
let toastTimer = null

function getDataService() {
  if (!dataServicePromise) dataServicePromise = import('./teacherDataService.js')
  return dataServicePromise
}

function returnToHome() {
  window.location.replace('./index.html')
}

function timestampToDate(value) {
  if (value?.toDate instanceof Function) return value.toDate()
  if (typeof value?.seconds === 'number') return new Date(value.seconds * 1000)
  if (value instanceof Date) return value
  if (typeof value === 'number' || typeof value === 'string') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date
  }
  return null
}

function getDateKey(date) {
  if (!date) return 'unknown'
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: KOREA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function normalizeActivity(activity) {
  const activityDate = timestampToDate(activity.createdAt)
    || timestampToDate(activity.timing?.submittedAt)
    || timestampToDate(activity.timing?.chatEndedAt)

  return {
    ...activity,
    activityDate,
    dateKey: getDateKey(activityDate),
    userName: activity.user?.name?.trim() || '이름 없음',
    userEmail: activity.user?.email || '',
  }
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.round((Number(milliseconds) || 0) / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds}초`
  return `${minutes}분 ${seconds}초`
}

function formatRecordDate(activity) {
  if (!activity.activityDate) return '날짜 정보 없음'
  return `${shortDateFormatter.format(activity.activityDate)} ${timeFormatter.format(activity.activityDate)}`
}

function setAdminProfile(user) {
  const displayName = user.displayName?.trim() || '관리자'
  teacherUserName.textContent = displayName
  teacherUserEmail.textContent = user.email || ''
  teacherUserInitial.textContent = displayName.slice(0, 1)

  if (user.photoURL) {
    teacherUserPhoto.src = user.photoURL
    teacherUserPhoto.alt = `${displayName}님의 프로필 사진`
    teacherUserPhoto.hidden = false
    teacherUserInitial.hidden = true
  } else {
    teacherUserPhoto.removeAttribute('src')
    teacherUserPhoto.hidden = true
    teacherUserInitial.hidden = false
  }
}

function showToast(message, type = 'success') {
  window.clearTimeout(toastTimer)
  dashboardToast.textContent = message
  dashboardToast.className = `dashboard-toast is-${type}`
  dashboardToast.hidden = false
  toastTimer = window.setTimeout(() => {
    dashboardToast.hidden = true
  }, 4200)
}

function getDateGroups() {
  const groups = new Map()
  state.activities.forEach((activity) => {
    groups.set(activity.dateKey, (groups.get(activity.dateKey) || 0) + 1)
  })
  return [...groups.entries()].sort(([a], [b]) => {
    if (a === 'unknown') return 1
    if (b === 'unknown') return -1
    return b.localeCompare(a)
  })
}

function renderDateFilters() {
  dateFilterList.replaceChildren()
  const dateGroups = getDateGroups()

  if (dateGroups.length === 0) {
    const empty = document.createElement('p')
    empty.className = 'sidebar-empty'
    empty.textContent = '저장된 날짜가 없어요.'
    dateFilterList.append(empty)
    toggleAllDatesButton.disabled = true
    toggleAllDatesButton.textContent = '전체 선택'
    return
  }

  toggleAllDatesButton.disabled = false
  toggleAllDatesButton.textContent = state.selectedDates.size === dateGroups.length ? '전체 해제' : '전체 선택'

  dateGroups.forEach(([dateKey, count]) => {
    const label = document.createElement('label')
    label.className = 'date-option'

    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.value = dateKey
    checkbox.checked = state.selectedDates.has(dateKey)
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) state.selectedDates.add(dateKey)
      else state.selectedDates.delete(dateKey)
      renderDateFilters()
      renderRecordList(true)
    })

    const customCheck = document.createElement('span')
    customCheck.className = 'custom-checkbox'
    customCheck.setAttribute('aria-hidden', 'true')

    const text = document.createElement('span')
    text.className = 'date-option-copy'
    const strong = document.createElement('strong')
    if (dateKey === 'unknown') {
      strong.textContent = '날짜 정보 없음'
    } else {
      const representative = state.activities.find((activity) => activity.dateKey === dateKey)
      strong.textContent = fullDateFormatter.format(representative.activityDate)
    }
    const small = document.createElement('small')
    small.textContent = `${count}개의 기록`
    text.append(strong, small)
    label.append(checkbox, customCheck, text)
    dateFilterList.append(label)
  })
}

function getVisibleActivities() {
  return state.activities.filter((activity) => state.selectedDates.has(activity.dateKey))
}

function createRecordRow(activity) {
  const row = document.createElement('div')
  row.className = 'record-row'
  row.setAttribute('role', 'option')
  row.setAttribute('aria-selected', String(activity.id === state.selectedActivityId))
  row.classList.toggle('is-selected', activity.id === state.selectedActivityId)
  row.dataset.activityId = activity.id

  const selectButton = document.createElement('button')
  selectButton.className = 'record-select'
  selectButton.type = 'button'
  const avatar = document.createElement('span')
  avatar.className = 'record-avatar'
  avatar.textContent = activity.userName.slice(0, 1)
  const copy = document.createElement('span')
  copy.className = 'record-copy'
  const label = document.createElement('strong')
  label.textContent = `${activity.userName} (${formatRecordDate(activity)})`
  const email = document.createElement('small')
  email.textContent = activity.userEmail || '이메일 정보 없음'
  copy.append(label, email)
  selectButton.append(avatar, copy)
  selectButton.addEventListener('click', () => selectActivity(activity.id))

  const deleteButton = document.createElement('button')
  deleteButton.className = 'record-delete'
  deleteButton.type = 'button'
  deleteButton.setAttribute('aria-label', `${activity.userName}의 기록 삭제`)
  deleteButton.textContent = '삭제'
  deleteButton.addEventListener('click', () => openDeleteDialog(activity.id))
  row.append(selectButton, deleteButton)
  return row
}

function renderRecordList(chooseFallback = false) {
  recordList.replaceChildren()
  const visibleActivities = getVisibleActivities()
  recordCount.textContent = String(visibleActivities.length)

  if (chooseFallback && !visibleActivities.some((activity) => activity.id === state.selectedActivityId)) {
    state.selectedActivityId = visibleActivities[0]?.id || null
  }

  if (visibleActivities.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'record-list-empty'
    empty.innerHTML = '<span aria-hidden="true">☁</span><p>선택한 날짜에<br />학생 기록이 없어요.</p>'
    recordList.append(empty)
    clearActivityDetail()
    return
  }

  visibleActivities.forEach((activity) => recordList.append(createRecordRow(activity)))
  if (state.selectedActivityId) renderActivityDetail()
}

function renderDurationSummary(activity) {
  durationSummary.replaceChildren()
  const metrics = [
    ['대화 시간', formatDuration(activity.timing?.chatDurationMs)],
    ['그림 시간', formatDuration(activity.timing?.drawingDurationMs)],
    ['대화 횟수', `${activity.turnCount || 0}회`],
  ]

  metrics.forEach(([label, value]) => {
    const item = document.createElement('span')
    const small = document.createElement('small')
    const strong = document.createElement('strong')
    small.textContent = label
    strong.textContent = value
    item.append(small, strong)
    durationSummary.append(item)
  })
}

function renderConversation(activity) {
  conversationList.replaceChildren()
  const messages = Array.isArray(activity.conversation) ? activity.conversation : []

  if (messages.length === 0) {
    const empty = document.createElement('p')
    empty.className = 'conversation-missing'
    empty.textContent = '저장된 대화 내용이 없어요.'
    conversationList.append(empty)
    return
  }

  messages.forEach((message) => {
    const isStudent = message.role === 'user'
    const article = document.createElement('article')
    article.className = `dashboard-message ${isStudent ? 'is-student' : 'is-bot'}`
    const avatar = document.createElement('span')
    avatar.textContent = isStudent ? activity.userName.slice(0, 1) : '봄'
    const body = document.createElement('div')
    const author = document.createElement('strong')
    author.textContent = isStudent ? activity.userName : '마음봄'
    const content = document.createElement('p')
    content.textContent = typeof message.content === 'string' ? message.content : ''
    body.append(author, content)
    article.append(avatar, body)
    conversationList.append(article)
  })
}

function revokeDrawingUrl() {
  if (!state.currentDrawingUrl) return
  URL.revokeObjectURL(state.currentDrawingUrl)
  state.currentDrawingUrl = null
}

function showDrawingError(message) {
  drawingLoading.hidden = true
  drawingFigure.hidden = true
  drawingError.querySelector('p').textContent = message
  drawingError.hidden = false
}

async function loadDrawing(activity) {
  const requestId = ++state.drawingRequestId
  revokeDrawingUrl()
  drawingError.hidden = true
  drawingFigure.hidden = true
  drawingLoading.hidden = false
  drawingContent.hidden = false
  drawingEmpty.hidden = true

  try {
    const { fetchDrawingBlob } = await getDataService()
    const blob = await fetchDrawingBlob(activity)
    if (requestId !== state.drawingRequestId) return

    state.currentDrawingUrl = URL.createObjectURL(blob)
    studentDrawing.src = state.currentDrawingUrl
    studentDrawing.alt = `${activity.userName} 학생이 제출한 오늘의 그림`
    drawingCaption.textContent = `${activity.userName} · ${formatRecordDate(activity)}`
    drawingLoading.hidden = true
    drawingFigure.hidden = false
  } catch (error) {
    if (requestId !== state.drawingRequestId) return
    const message = {
      'storage/invalid-activity-path': '이 기록의 그림 경로가 일치하지 않습니다. 원본 기록을 확인해 주세요.',
      'storage/unauthorized': '그림을 볼 권한이 없어요. Storage 보안 규칙을 확인해 주세요.',
    }[error?.code] ?? '그림을 불러오지 못했어요. Storage 권한과 CORS 설정을 확인해 주세요.'
    showDrawingError(message)
  }
}

function clearActivityDetail() {
  state.selectedActivityId = null
  state.drawingRequestId += 1
  revokeDrawingUrl()
  activityMeta.hidden = true
  conversationContent.hidden = true
  conversationEmpty.hidden = false
  drawingContent.hidden = true
  drawingEmpty.hidden = false
  deleteSelectedButton.hidden = true
}

function renderActivityDetail() {
  const activity = state.activities.find((item) => item.id === state.selectedActivityId)
  if (!activity) {
    clearActivityDetail()
    return
  }

  selectedStudentName.textContent = activity.userName
  selectedActivityTime.textContent = formatRecordDate(activity)
  selectedActivityTime.dateTime = activity.activityDate?.toISOString() || ''
  activityMeta.hidden = false
  conversationEmpty.hidden = true
  conversationContent.hidden = false
  deleteSelectedButton.hidden = false
  renderDurationSummary(activity)
  renderConversation(activity)
  loadDrawing(activity)
}

function selectActivity(activityId) {
  state.selectedActivityId = activityId
  recordList.querySelectorAll('.record-row').forEach((row) => {
    const selected = row.dataset.activityId === activityId
    row.classList.toggle('is-selected', selected)
    row.setAttribute('aria-selected', String(selected))
  })
  renderActivityDetail()
}

function showLoadingState() {
  dateFilterList.innerHTML = '<div class="sidebar-loading"><i></i><span>날짜를 불러오는 중…</span></div>'
  recordList.innerHTML = '<div class="sidebar-loading"><i></i><span>기록을 불러오는 중…</span></div>'
  refreshButton.disabled = true
  refreshButton.classList.add('is-loading')
}

function showLoadError(error) {
  const permissionError = error?.code === 'permission-denied'
  const message = permissionError
    ? 'Firestore 읽기 권한이 없어요. 관리자 보안 규칙을 확인해 주세요.'
    : '학생 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
  dateFilterList.innerHTML = `<p class="sidebar-empty is-error">${message}</p>`
  recordList.innerHTML = '<button class="retry-data" type="button">다시 불러오기</button>'
  recordList.querySelector('button').addEventListener('click', loadDashboardData)
  recordCount.textContent = '0'
  clearActivityDetail()
  showToast(message, 'error')
}

async function loadDashboardData() {
  showLoadingState()

  try {
    const { fetchStudentActivities } = await getDataService()
    const activities = await fetchStudentActivities()
    state.activities = activities
      .map(normalizeActivity)
      .sort((a, b) => (b.activityDate?.getTime() || 0) - (a.activityDate?.getTime() || 0))
    state.selectedDates = new Set(getDateGroups().map(([dateKey]) => dateKey))
    state.selectedActivityId = state.activities[0]?.id || null
    state.hasLoadedOnce = true
    renderDateFilters()
    renderRecordList()
  } catch (error) {
    showLoadError(error)
  } finally {
    refreshButton.disabled = false
    refreshButton.classList.remove('is-loading')
  }
}

function openDeleteDialog(activityId) {
  const activity = state.activities.find((item) => item.id === activityId)
  if (!activity) return
  state.pendingDeleteId = activityId
  deleteRecordName.textContent = `${activity.userName} (${formatRecordDate(activity)})`
  deleteDialog.showModal()
  confirmDeleteButton.focus()
}

async function deletePendingActivity() {
  const activity = state.activities.find((item) => item.id === state.pendingDeleteId)
  if (!activity) {
    deleteDialog.close()
    return
  }

  confirmDeleteButton.disabled = true
  confirmDeleteButton.textContent = '삭제 중…'

  try {
    const { deleteStudentActivity } = await getDataService()
    const result = await deleteStudentActivity(activity)
    const deletedWasSelected = state.selectedActivityId === activity.id
    state.activities = state.activities.filter((item) => item.id !== activity.id)

    const availableDates = new Set(state.activities.map((item) => item.dateKey))
    state.selectedDates = new Set([...state.selectedDates].filter((dateKey) => availableDates.has(dateKey)))
    if (deletedWasSelected) state.selectedActivityId = getVisibleActivities()[0]?.id || null

    renderDateFilters()
    renderRecordList(true)
    deleteDialog.close()
    showToast(
      result.storageDeleted
        ? '대화 기록과 그림을 삭제했습니다.'
        : '기록은 삭제했지만 Storage 그림 정리가 필요합니다.',
      result.storageDeleted ? 'success' : 'warning',
    )
  } catch (error) {
    const message = {
      'storage/invalid-activity-path': '그림 경로가 일치하지 않아 기록을 보존했습니다. 원본 기록을 확인해 주세요.',
      'permission-denied': '삭제 권한이 없어요. Firebase 보안 규칙을 확인해 주세요.',
      'storage/unauthorized': '삭제 권한이 없어요. Firebase 보안 규칙을 확인해 주세요.',
    }[error?.code] ?? '기록을 삭제하지 못했어요. 다시 시도해 주세요.'
    showToast(message, 'error')
  } finally {
    state.pendingDeleteId = null
    confirmDeleteButton.disabled = false
    confirmDeleteButton.textContent = '삭제하기'
  }
}

toggleAllDatesButton.addEventListener('click', () => {
  const allDateKeys = getDateGroups().map(([dateKey]) => dateKey)
  state.selectedDates = state.selectedDates.size === allDateKeys.length
    ? new Set()
    : new Set(allDateKeys)
  renderDateFilters()
  renderRecordList(true)
})

refreshButton.addEventListener('click', loadDashboardData)
deleteSelectedButton.addEventListener('click', () => openDeleteDialog(state.selectedActivityId))
confirmDeleteButton.addEventListener('click', deletePendingActivity)
retryDrawingButton.addEventListener('click', () => {
  const activity = state.activities.find((item) => item.id === state.selectedActivityId)
  if (activity) loadDrawing(activity)
})
deleteDialog.addEventListener('close', () => {
  if (deleteDialog.returnValue === 'cancel') state.pendingDeleteId = null
})
window.addEventListener('beforeunload', revokeDrawingUrl)

function showTeacherDashboard(user) {
  setAdminProfile(user)
  accessCheck.hidden = true
  dashboard.hidden = false
  loadDashboardData()
}

if (!isFirebaseConfigured || !auth || !hasConfiguredAdmins) {
  returnToHome()
} else {
  onAuthStateChanged(
    auth,
    (user) => {
      if (!isAdminUser(user)) {
        returnToHome()
        return
      }
      showTeacherDashboard(user)
    },
    returnToHome,
  )
}
