import './style.css'
import './student.css'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { auth, isFirebaseConfigured } from './firebaseConfig.js'

const OPENAI_API_URL = 'https://api.openai.com/v1'
const CHAT_MODEL = 'gpt-5.4-mini'
const MIN_TURNS = 3
const MAX_TURNS = 7

const state = {
  apiKey: '',
  previousResponseId: null,
  turnCount: 0,
  isRequesting: false,
  isSubmitting: false,
  currentUser: null,
  chatStartedAt: null,
  chatStartedPerformance: null,
  chatEndedAt: null,
  chatDurationMs: null,
  drawingStartedAt: null,
  drawingStartedPerformance: null,
  conversation: [
    {
      role: 'assistant',
      content: '안녕! 오늘 학교에서 보낸 하루 중 가장 먼저 떠오르는 순간은 무엇이야? 기쁘거나 속상한 일, 평범한 일도 모두 좋아.',
    },
  ],
  preparedSubmission: null,
}

const views = {
  key: document.querySelector('#api-gate'),
  chat: document.querySelector('#chat-view'),
  draw: document.querySelector('#draw-view'),
  complete: document.querySelector('#complete-view'),
}

const studentApp = document.querySelector('#student-app')
const studentAuthGate = document.querySelector('#student-auth-gate')
const studentAuthChecking = document.querySelector('#student-auth-checking')
const studentLoginRequired = document.querySelector('#student-login-required')
const studentAuthError = document.querySelector('#student-auth-error')
const studentUserPhoto = document.querySelector('#student-user-photo')
const studentUserInitial = document.querySelector('#student-user-initial')
const studentUserName = document.querySelector('#student-user-name')
const studentUserEmail = document.querySelector('#student-user-email')
const studentLogoutButton = document.querySelector('#student-logout')

const apiKeyForm = document.querySelector('#api-key-form')
const apiKeyInput = document.querySelector('#api-key')
const toggleKeyButton = document.querySelector('#toggle-key')
const verifyKeyButton = document.querySelector('#verify-key')
const keyStatus = document.querySelector('#key-status')

const chatForm = document.querySelector('#chat-form')
const chatInput = document.querySelector('#chat-input')
const sendButton = document.querySelector('#send-message')
const chatMessages = document.querySelector('#chat-messages')
const chatError = document.querySelector('#chat-error')
const typingIndicator = document.querySelector('#typing-indicator')
const turnCountElement = document.querySelector('#turn-count')
const turnProgress = document.querySelector('#turn-progress')
const turnGuidance = document.querySelector('#turn-guidance')
const finishChatButton = document.querySelector('#finish-chat')
const finishHelp = document.querySelector('#finish-help')

const confirmDialog = document.querySelector('#confirm-dialog')
const cancelFinishButton = document.querySelector('#cancel-finish')
const confirmFinishButton = document.querySelector('#confirm-finish')

const canvas = document.querySelector('#drawing-canvas')
const canvasWrap = document.querySelector('#canvas-wrap')
const canvasHint = document.querySelector('#canvas-hint')
const undoButton = document.querySelector('#undo-drawing')
const clearButton = document.querySelector('#clear-drawing')
const submitDrawingButton = document.querySelector('#submit-drawing')
const submissionStatus = document.querySelector('#submission-status')
const returnDrawingButton = document.querySelector('#return-drawing')
const brightnessRange = document.querySelector('#brightness-range')
const opacityRange = document.querySelector('#opacity-range')
const sizeRange = document.querySelector('#size-range')
const brightnessOutput = document.querySelector('#brightness-output')
const opacityOutput = document.querySelector('#opacity-output')
const sizeOutput = document.querySelector('#size-output')
const brushPreview = document.querySelector('#brush-preview')

let lastFocusedElement = null
let canvasContext = null
let canvasInitialized = false
let isDrawing = false
let activePointerId = null
let lastPoint = null
let drawingHistory = []
let currentTool = 'pen'
let currentColor = '#39443d'
let resizeTimer = null

function showStudentLoginRequired(message) {
  state.currentUser = null
  studentApp.hidden = true
  studentAuthGate.hidden = false
  studentAuthChecking.hidden = true
  studentLoginRequired.hidden = false
  studentAuthError.textContent = message
}

function showStudentAccount(user) {
  const displayName = user.displayName?.trim() || '이름 없음'
  state.currentUser = user
  studentUserName.textContent = displayName
  studentUserEmail.textContent = user.email || ''
  studentUserInitial.textContent = displayName.slice(0, 1)

  if (user.photoURL) {
    studentUserPhoto.src = user.photoURL
    studentUserPhoto.alt = `${displayName}님의 프로필 사진`
    studentUserPhoto.hidden = false
    studentUserInitial.hidden = true
  } else {
    studentUserPhoto.removeAttribute('src')
    studentUserPhoto.hidden = true
    studentUserInitial.hidden = false
  }

  studentAuthGate.hidden = true
  studentLoginRequired.hidden = true
  studentApp.hidden = false
}

function initializeStudentAuth() {
  if (!isFirebaseConfigured || !auth) {
    showStudentLoginRequired('Firebase 환경 설정을 확인한 뒤 다시 시도해 주세요.')
    return
  }

  onAuthStateChanged(
    auth,
    (user) => {
      if (user) {
        showStudentAccount(user)
      } else {
        showStudentLoginRequired('홈에서 Google 계정으로 로그인한 뒤 다시 시작해 주세요.')
      }
    },
    () => {
      showStudentLoginRequired('로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.')
    },
  )
}

studentLogoutButton.addEventListener('click', async () => {
  if (!auth) return
  studentLogoutButton.disabled = true

  try {
    await signOut(auth)
    window.location.replace('./index.html')
  } catch {
    studentLogoutButton.disabled = false
    submissionStatus.textContent = '로그아웃하지 못했어요. 잠시 후 다시 시도해 주세요.'
    submissionStatus.className = 'is-error'
  }
})

function showView(name) {
  Object.values(views).forEach((view) => {
    view.hidden = true
  })
  views[name].hidden = false

  const currentStep = name === 'complete' ? 'draw' : name
  const order = ['key', 'chat', 'draw']
  const currentIndex = order.indexOf(currentStep)

  document.querySelectorAll('[data-step-indicator]').forEach((indicator) => {
    const stepIndex = order.indexOf(indicator.dataset.stepIndicator)
    indicator.classList.toggle('is-active', stepIndex === currentIndex)
    indicator.classList.toggle('is-complete', stepIndex < currentIndex || name === 'complete')
  })

  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function setButtonLoading(button, isLoading, loadingText, defaultText) {
  button.disabled = isLoading
  button.classList.toggle('is-loading', isLoading)
  const textNode = button.querySelector('span')
  if (textNode) textNode.textContent = isLoading ? loadingText : defaultText
}

function getFriendlyApiError(response, details = '') {
  if (response?.status === 401) return 'API 키가 올바르지 않아요. 다시 확인해 주세요.'
  if (response?.status === 403) return '이 API 키에는 모델을 사용할 권한이 없어요.'
  if (response?.status === 404) return `${CHAT_MODEL} 모델을 사용할 수 없는 계정이에요.`
  if (response?.status === 429) return 'API 사용 한도를 초과했거나 결제 설정이 필요해요.'
  if (response && !response.ok) return details || 'OpenAI API 요청을 처리하지 못했어요.'
  return '네트워크 연결을 확인한 뒤 다시 시도해 주세요.'
}

async function getApiErrorDetails(response) {
  try {
    const data = await response.json()
    return data?.error?.message || ''
  } catch {
    return ''
  }
}

async function verifyApiKey(apiKey) {
  const response = await fetch(`${OPENAI_API_URL}/models/${CHAT_MODEL}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })

  if (!response.ok) {
    const details = await getApiErrorDetails(response)
    throw new Error(getFriendlyApiError(response, details))
  }

  return response.json()
}

apiKeyForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const apiKey = apiKeyInput.value.trim()

  if (!apiKey) {
    keyStatus.textContent = 'API 키를 입력해 주세요.'
    keyStatus.className = 'form-status is-error'
    apiKeyInput.focus()
    return
  }

  keyStatus.textContent = 'API 키와 모델 사용 권한을 확인하고 있어요…'
  keyStatus.className = 'form-status is-checking'
  setButtonLoading(verifyKeyButton, true, '확인하고 있어요…', 'API 키 확인하고 시작하기')

  try {
    await verifyApiKey(apiKey)
    state.apiKey = apiKey
    apiKeyInput.value = ''
    keyStatus.textContent = '확인되었어요. 대화 화면을 열고 있어요.'
    keyStatus.className = 'form-status is-success'
    showView('chat')
    setTimeout(() => chatInput.focus(), 250)
  } catch (error) {
    keyStatus.textContent = error instanceof TypeError
      ? getFriendlyApiError(null)
      : error.message
    keyStatus.className = 'form-status is-error'
  } finally {
    setButtonLoading(verifyKeyButton, false, '확인하고 있어요…', 'API 키 확인하고 시작하기')
  }
})

toggleKeyButton.addEventListener('click', () => {
  const shouldShow = apiKeyInput.type === 'password'
  apiKeyInput.type = shouldShow ? 'text' : 'password'
  toggleKeyButton.setAttribute('aria-label', shouldShow ? 'API 키 숨기기' : 'API 키 표시')
  toggleKeyButton.classList.toggle('is-visible', shouldShow)
  apiKeyInput.focus()
})

function buildInstructions(nextTurn) {
  const closingInstruction = nextTurn >= MAX_TURNS
    ? '이번이 마지막 대화 차례이므로 새로운 질문을 던지지 말고, 학생이 나눈 이야기를 짧고 따뜻하게 정리하며 그림으로 표현해 보자고 안내하세요.'
    : '학생의 말을 짧게 인정한 다음, 오늘의 경험이나 감정을 더 살펴볼 수 있는 열린 질문을 정확히 하나만 하세요.'

  return `당신은 중고등학생용 사회정서학습 서비스 "마음봄"의 다정한 대화 친구입니다.
오늘 학교생활을 돌아보도록 돕되 상담가나 의료인처럼 행동하지 마세요.
한국어 존댓말 없이 편안하고 친근하게 말하고, 답변은 2~3문장과 180자 이내로 작성하세요.
진단, 평가, 훈계, 과도한 낙관을 피하고 개인정보를 묻지 마세요.
학생이 자해, 타해 또는 즉각적인 위험을 말하면 대화를 이어가기보다 가까운 믿을 만한 어른이나 긴급 도움을 지금 요청하도록 분명하게 안내하세요.
현재 학생의 대화 차례는 ${nextTurn}/${MAX_TURNS}입니다. ${closingInstruction}`
}

function extractResponseText(data) {
  return (data.output || [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content || [])
    .filter((part) => part.type === 'output_text')
    .map((part) => part.text)
    .join('\n')
    .trim()
}

async function requestChatResponse(message) {
  const nextTurn = state.turnCount + 1
  const requestBody = {
    model: CHAT_MODEL,
    instructions: buildInstructions(nextTurn),
    input: [{ role: 'user', content: [{ type: 'input_text', text: message }] }],
    reasoning: { effort: 'none' },
    max_output_tokens: 500,
  }

  if (state.previousResponseId) requestBody.previous_response_id = state.previousResponseId

  const response = await fetch(`${OPENAI_API_URL}/responses`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${state.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  })

  if (!response.ok) {
    const details = await getApiErrorDetails(response)
    throw new Error(getFriendlyApiError(response, details))
  }

  const data = await response.json()
  const text = extractResponseText(data)
  if (!text) throw new Error('답변을 읽지 못했어요. 잠시 후 다시 시도해 주세요.')

  state.previousResponseId = data.id
  return text
}

function createMessageElement(role, content, failed = false) {
  const article = document.createElement('article')
  article.className = `chat-message chat-message--${role === 'assistant' ? 'bot' : 'user'}`
  if (failed) article.classList.add('is-failed')

  const avatar = document.createElement('span')
  avatar.className = 'message-avatar'
  avatar.setAttribute('aria-hidden', 'true')
  avatar.textContent = role === 'assistant' ? '봄' : '나'

  const body = document.createElement('div')
  const author = document.createElement('span')
  author.className = 'message-author'
  author.textContent = role === 'assistant' ? '마음봄' : '나'
  const paragraph = document.createElement('p')
  paragraph.textContent = content
  body.append(author, paragraph)
  article.append(avatar, body)
  return article
}

function appendMessage(role, content, failed = false) {
  chatMessages.append(createMessageElement(role, content, failed))
  chatMessages.scrollTo({ top: chatMessages.scrollHeight, behavior: 'smooth' })
}

function updateTurnUI() {
  turnCountElement.textContent = String(state.turnCount)
  turnProgress.style.width = `${(state.turnCount / MAX_TURNS) * 100}%`

  if (state.turnCount < MIN_TURNS) {
    const remaining = MIN_TURNS - state.turnCount
    turnGuidance.textContent = `${remaining}번 더 대화하면 그림 활동으로 넘어갈 수 있어요.`
    finishHelp.textContent = '3회 이상 대화하면 버튼이 활성화돼요.'
    finishChatButton.disabled = true
  } else if (state.turnCount < MAX_TURNS) {
    turnGuidance.textContent = '이제 대화를 마치거나 조금 더 이야기할 수 있어요.'
    finishHelp.textContent = '준비되었다면 그림 활동으로 넘어가세요.'
    finishChatButton.disabled = state.isRequesting
  } else {
    turnGuidance.textContent = '오늘의 대화를 모두 나누었어요. 그림으로 표현해 볼까요?'
    finishHelp.textContent = '최대 대화 횟수에 도달했어요.'
    finishChatButton.disabled = state.isRequesting
    chatInput.disabled = true
    sendButton.disabled = true
    chatInput.placeholder = '오늘의 대화를 모두 마쳤어요.'
  }
}

function resizeChatInput() {
  chatInput.style.height = 'auto'
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 132)}px`
}

chatInput.addEventListener('input', resizeChatInput)
chatInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    chatForm.requestSubmit()
  }
})

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const message = chatInput.value.trim()
  if (!message || state.isRequesting || state.turnCount >= MAX_TURNS) return

  if (state.chatStartedAt === null) {
    state.chatStartedAt = Date.now()
    state.chatStartedPerformance = performance.now()
  }

  state.isRequesting = true
  chatError.textContent = ''
  chatInput.value = ''
  resizeChatInput()
  appendMessage('user', message)
  chatInput.disabled = true
  sendButton.disabled = true
  typingIndicator.hidden = false
  updateTurnUI()

  try {
    const answer = await requestChatResponse(message)
    state.conversation.push({ role: 'user', content: message }, { role: 'assistant', content: answer })
    state.turnCount += 1
    appendMessage('assistant', answer)
  } catch (error) {
    const errorMessage = error instanceof TypeError ? getFriendlyApiError(null) : error.message
    chatError.textContent = `${errorMessage} 방금 입력한 내용을 다시 보내 주세요.`
  } finally {
    state.isRequesting = false
    typingIndicator.hidden = true
    if (state.turnCount < MAX_TURNS) {
      chatInput.disabled = false
      sendButton.disabled = false
      chatInput.focus()
    }
    updateTurnUI()
  }
})

function openConfirmDialog() {
  if (finishChatButton.disabled) return
  lastFocusedElement = document.activeElement
  confirmDialog.hidden = false
  document.body.classList.add('dialog-open')
  confirmFinishButton.focus()
}

function closeConfirmDialog() {
  confirmDialog.hidden = true
  document.body.classList.remove('dialog-open')
  lastFocusedElement?.focus()
}

finishChatButton.addEventListener('click', openConfirmDialog)
cancelFinishButton.addEventListener('click', closeConfirmDialog)
confirmDialog.addEventListener('click', (event) => {
  if (event.target === confirmDialog) closeConfirmDialog()
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !confirmDialog.hidden) closeConfirmDialog()
})

confirmFinishButton.addEventListener('click', () => {
  const transitionTime = Date.now()
  const transitionPerformance = performance.now()
  state.chatEndedAt = transitionTime
  state.chatDurationMs = Math.max(
    0,
    transitionPerformance - (state.chatStartedPerformance ?? transitionPerformance),
  )
  state.drawingStartedAt = transitionTime
  state.drawingStartedPerformance = transitionPerformance
  closeConfirmDialog()
  showView('draw')
  requestAnimationFrame(() => initializeCanvas())
})

function getCanvasDisplaySize() {
  const rect = canvas.getBoundingClientRect()
  return { width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
}

function fillCanvasWhite() {
  canvasContext.save()
  canvasContext.setTransform(1, 0, 0, 1, 0, 0)
  canvasContext.globalAlpha = 1
  canvasContext.globalCompositeOperation = 'source-over'
  canvasContext.fillStyle = '#ffffff'
  canvasContext.fillRect(0, 0, canvas.width, canvas.height)
  canvasContext.restore()
}

function resizeCanvas(preserve = true) {
  if (canvasWrap.offsetParent === null) return

  const oldCanvas = document.createElement('canvas')
  oldCanvas.width = canvas.width
  oldCanvas.height = canvas.height
  if (preserve && canvas.width && canvas.height) oldCanvas.getContext('2d').drawImage(canvas, 0, 0)

  const { width, height } = getCanvasDisplaySize()
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * pixelRatio)
  canvas.height = Math.round(height * pixelRatio)
  canvasContext = canvas.getContext('2d', { alpha: false })
  canvasContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  fillCanvasWhite()

  if (preserve && oldCanvas.width && oldCanvas.height) {
    canvasContext.drawImage(oldCanvas, 0, 0, oldCanvas.width, oldCanvas.height, 0, 0, width, height)
  }
}

function initializeCanvas() {
  if (!canvasInitialized) {
    canvasInitialized = true
    resizeCanvas(false)
    updateBrushPreview()
  } else {
    resizeCanvas(true)
  }
}

function pushDrawingHistory() {
  drawingHistory.push(canvas.toDataURL('image/png'))
  if (drawingHistory.length > 20) drawingHistory.shift()
  undoButton.disabled = drawingHistory.length === 0
}

function restoreSnapshot(snapshot) {
  const image = new Image()
  image.addEventListener('load', () => {
    fillCanvasWhite()
    canvasContext.save()
    canvasContext.setTransform(1, 0, 0, 1, 0, 0)
    canvasContext.drawImage(image, 0, 0, canvas.width, canvas.height)
    canvasContext.restore()
  })
  image.src = snapshot
}

function hexToRgb(hex) {
  const value = hex.replace('#', '')
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  }
}

function getAdjustedColor() {
  const { r, g, b } = hexToRgb(currentColor)
  const factor = Number(brightnessRange.value) / 100
  const adjust = (channel) => Math.max(0, Math.min(255, Math.round(channel * factor)))
  return `rgb(${adjust(r)}, ${adjust(g)}, ${adjust(b)})`
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect()
  return { x: event.clientX - rect.left, y: event.clientY - rect.top }
}

function configureBrush() {
  canvasContext.lineCap = 'round'
  canvasContext.lineJoin = 'round'
  canvasContext.globalCompositeOperation = 'source-over'
  canvasContext.strokeStyle = currentTool === 'eraser' ? '#ffffff' : getAdjustedColor()
  canvasContext.globalAlpha = currentTool === 'eraser' ? 1 : Number(opacityRange.value) / 100
  canvasContext.lineWidth = Number(sizeRange.value) * (currentTool === 'eraser' ? 1.5 : 1)
}

function startDrawing(event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  event.preventDefault()
  pushDrawingHistory()
  isDrawing = true
  activePointerId = event.pointerId
  canvas.setPointerCapture(event.pointerId)
  lastPoint = getCanvasPoint(event)
  configureBrush()
  canvasHint.hidden = true

  canvasContext.beginPath()
  canvasContext.arc(lastPoint.x, lastPoint.y, canvasContext.lineWidth / 2, 0, Math.PI * 2)
  canvasContext.fillStyle = canvasContext.strokeStyle
  canvasContext.globalAlpha = currentTool === 'eraser' ? 1 : Number(opacityRange.value) / 100
  canvasContext.fill()
}

function continueDrawing(event) {
  if (!isDrawing || event.pointerId !== activePointerId) return
  event.preventDefault()
  const point = getCanvasPoint(event)
  configureBrush()
  canvasContext.beginPath()
  canvasContext.moveTo(lastPoint.x, lastPoint.y)
  canvasContext.lineTo(point.x, point.y)
  canvasContext.stroke()
  lastPoint = point
}

function stopDrawing(event) {
  if (!isDrawing || event.pointerId !== activePointerId) return
  isDrawing = false
  activePointerId = null
  lastPoint = null
  canvasContext.globalAlpha = 1
}

canvas.addEventListener('pointerdown', startDrawing)
canvas.addEventListener('pointermove', continueDrawing)
canvas.addEventListener('pointerup', stopDrawing)
canvas.addEventListener('pointercancel', stopDrawing)

document.querySelectorAll('[data-tool]').forEach((button) => {
  button.addEventListener('click', () => {
    currentTool = button.dataset.tool
    document.querySelectorAll('[data-tool]').forEach((toolButton) => {
      const selected = toolButton === button
      toolButton.classList.toggle('is-selected', selected)
      toolButton.setAttribute('aria-pressed', String(selected))
    })
    canvas.classList.toggle('is-erasing', currentTool === 'eraser')
    updateBrushPreview()
  })
})

document.querySelectorAll('[data-color]').forEach((button) => {
  button.addEventListener('click', () => {
    currentColor = button.dataset.color
    currentTool = 'pen'
    document.querySelectorAll('[data-color]').forEach((colorButton) => {
      const selected = colorButton === button
      colorButton.classList.toggle('is-selected', selected)
      colorButton.setAttribute('aria-pressed', String(selected))
    })
    document.querySelectorAll('[data-tool]').forEach((toolButton) => {
      const selected = toolButton.dataset.tool === 'pen'
      toolButton.classList.toggle('is-selected', selected)
      toolButton.setAttribute('aria-pressed', String(selected))
    })
    canvas.classList.remove('is-erasing')
    updateBrushPreview()
  })
})

function updateBrushPreview() {
  brightnessOutput.textContent = `${brightnessRange.value}%`
  opacityOutput.textContent = `${opacityRange.value}%`
  sizeOutput.textContent = `${sizeRange.value}px`
  const previewSize = Math.min(36, Math.max(4, Number(sizeRange.value)))
  brushPreview.style.width = `${previewSize}px`
  brushPreview.style.height = `${previewSize}px`
  brushPreview.style.backgroundColor = currentTool === 'eraser' ? '#ffffff' : getAdjustedColor()
  brushPreview.style.opacity = currentTool === 'eraser' ? '1' : String(Number(opacityRange.value) / 100)
  brushPreview.classList.toggle('is-eraser', currentTool === 'eraser')
}

[brightnessRange, opacityRange, sizeRange].forEach((range) => {
  range.addEventListener('input', updateBrushPreview)
})

undoButton.addEventListener('click', () => {
  const snapshot = drawingHistory.pop()
  if (snapshot) restoreSnapshot(snapshot)
  undoButton.disabled = drawingHistory.length === 0
})

clearButton.addEventListener('click', () => {
  pushDrawingHistory()
  fillCanvasWhite()
  canvasHint.hidden = false
})

function canvasToPngBlob() {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error('그림을 PNG 파일로 만들지 못했어요.'))
      }
    }, 'image/png')
  })
}

function getSubmissionErrorMessage(error) {
  const messages = {
    'permission-denied': 'Firestore 저장 권한이 없어요. 보안 규칙을 확인해 주세요.',
    unavailable: 'Firebase 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
    'storage/unauthorized': '그림을 Storage에 저장할 권한이 없어요. 보안 규칙을 확인해 주세요.',
    'storage/quota-exceeded': 'Storage 사용 한도를 초과했어요.',
    'storage/retry-limit-exceeded': '그림 업로드 시간이 초과되었어요. 다시 시도해 주세요.',
    'storage/unknown': '그림 업로드 중 알 수 없는 오류가 발생했어요.',
  }

  return messages[error?.code] || error?.message || '제출 중 문제가 생겼어요. 다시 시도해 주세요.'
}

submitDrawingButton.addEventListener('click', async () => {
  if (state.isSubmitting) return
  if (!state.currentUser) {
    showStudentLoginRequired('로그인 시간이 만료되었어요. 홈에서 다시 로그인해 주세요.')
    return
  }
  if (state.chatStartedAt === null || state.chatEndedAt === null || state.drawingStartedAt === null) {
    submissionStatus.textContent = '활동 시간을 확인할 수 없어요. 대화 단계부터 다시 진행해 주세요.'
    submissionStatus.className = 'is-error'
    return
  }

  const submittedAt = Date.now()
  const drawingDurationMs = Math.max(
    0,
    performance.now() - (state.drawingStartedPerformance ?? performance.now()),
  )
  let submissionSucceeded = false

  state.isSubmitting = true
  submissionStatus.textContent = '대화 기록과 그림을 안전하게 저장하고 있어요…'
  submissionStatus.className = 'is-loading'
  setButtonLoading(submitDrawingButton, true, '제출하고 있어요…', '오늘의 마음 제출하기')

  try {
    const drawingBlob = await canvasToPngBlob()
    const { saveStudentActivity } = await import('./submissionService.js')
    const result = await saveStudentActivity({
      user: state.currentUser,
      conversation: state.conversation,
      turnCount: state.turnCount,
      chatbotModel: CHAT_MODEL,
      timing: {
        chatStartedAt: state.chatStartedAt,
        chatEndedAt: state.chatEndedAt,
        chatDurationMs: state.chatDurationMs,
        drawingStartedAt: state.drawingStartedAt,
        submittedAt,
        drawingDurationMs,
      },
      drawingBlob,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
    })

    state.preparedSubmission = {
      ...result,
      turnCount: state.turnCount,
      submittedAt,
    }
    submissionSucceeded = true

    window.dispatchEvent(new CustomEvent('maeumbom:submission-complete', {
      detail: state.preparedSubmission,
    }))
    showView('complete')
  } catch (error) {
    submissionStatus.textContent = getSubmissionErrorMessage(error)
    submissionStatus.className = 'is-error'
  } finally {
    state.isSubmitting = false
    setButtonLoading(submitDrawingButton, false, '제출하고 있어요…', '오늘의 마음 제출하기')
    if (submissionSucceeded) {
      submitDrawingButton.disabled = true
      submitDrawingButton.querySelector('span').textContent = '제출 완료'
      submissionStatus.textContent = '제출이 완료되었어요.'
      submissionStatus.className = 'is-success'
    }
  }
})

returnDrawingButton.addEventListener('click', () => {
  showView('draw')
  requestAnimationFrame(() => resizeCanvas(true))
})

window.addEventListener('resize', () => {
  if (!canvasInitialized || views.draw.hidden) return
  window.clearTimeout(resizeTimer)
  resizeTimer = window.setTimeout(() => resizeCanvas(true), 180)
})

window.addEventListener('beforeunload', () => {
  state.apiKey = ''
  state.previousResponseId = null
})

updateTurnUI()
updateBrushPreview()
initializeStudentAuth()
