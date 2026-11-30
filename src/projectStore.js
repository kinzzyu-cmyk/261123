import { DEFAULT_CONDITIONS } from './recommendation.js'
import { defaultLabConditions } from './fitLab.js'

const STORAGE_KEY = 'todaysFitProjects.v1'
const DB_NAME = 'TodaysFitAssets'
const DB_VERSION = 1
const IMAGE_STORE = 'images'
const knownStorage = new WeakMap()

export class WorkspaceConflict extends Error {}

export function createId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, '0')).join('')
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

export function createProject() {
  const now = new Date().toISOString()
  return {
    id: `tf-${createId()}`,
    version: 1,
    createdAt: now,
    updatedAt: now,
    completedSteps: [],
    lastRoute: 'brief',
    learner: { code: '', alias: '' },
    brief: { impression: '', problem: '', presentation: '', movement: '', designProblem: '' },
    firstFit: { top: '', bottom: '', outer: '', shoes: '', accessory: '', mainColor: '#d8c9b5', accentColor: '#8c775d', silhouette: '', reason: '', prediction: '', predictionReason: '', imageId: '' },
    savedPrediction: null,
    conditions: { ...DEFAULT_CONDITIONS },
    recommendationGenerated: false,
    recommendedConditions: null,
    lab: {
      selectedLook: 0,
      unlocked: false,
      ...defaultLabConditions(),
      observation: '', changedDetail: '', maintainedDetail: '', interpretation: '', expectedEffect: '', needsTest: '', history: [],
    },
    studio: {
      works: [], selectedLook: 0, replacementSlot: 'outer', selectedWorkId: '', replacements: {},
      replacedItem: '', replaceReason: '', maintainedReason: '', colorChange: '', silhouetteChange: '', proportionChange: '', clientConnection: '',
      mainColor: '#d8c9b5', accentColor: '#8c775d', imageId: '',
    },
    review: {
      decision: '', decisionReason: '', consideredCondition: '', modifiedDetail: '', expectedEffect: '', needsTest: '',
      peerGood: '', peerConsider: '', peerQuestion: '', applyFeedback: '', feedbackReason: '', pitch: '', finalReflection: '',
    },
    teacher: {
      brief: { level: '', feedback: '' },
      inquiry: { level: '', feedback: '' },
      redesign: { level: '', feedback: '' },
      reflection: { level: '', feedback: '' },
    },
  }
}

export function loadWorkspace() {
  let raw
  try {
    raw = localStorage.getItem(STORAGE_KEY)
    const parsed = JSON.parse(raw ?? 'null')
    if (parsed?.active?.version === 1 && Array.isArray(parsed.archived)) {
      knownStorage.set(parsed, raw)
      return parsed
    }
  } catch {
    // 읽을 수 없는 값은 원본이 남도록 저장 단계에서 충돌로 처리합니다.
  }
  const workspace = { active: createProject(), archived: [] }
  knownStorage.set(workspace, null)
  return workspace
}

function commit(workspace, active, archived, completedSteps = active.completedSteps) {
  if (localStorage.getItem(STORAGE_KEY) !== knownStorage.get(workspace)) {
    throw new WorkspaceConflict('다른 탭에서 저장했거나 기존 기록 형식을 읽을 수 없습니다. 새로고침 후 저장 기록을 확인하세요.')
  }
  const next = { active: { ...active, completedSteps, updatedAt: new Date().toISOString() }, archived }
  const raw = JSON.stringify(next)
  localStorage.setItem(STORAGE_KEY, raw)
  active.completedSteps = completedSteps
  active.updatedAt = next.active.updatedAt
  workspace.active = active
  workspace.archived = archived
  knownStorage.set(workspace, raw)
}

export function saveWorkspace(workspace) {
  commit(workspace, workspace.active, workspace.archived)
}

export function archiveActive(workspace, { completedSteps = workspace.active.completedSteps, open } = {}) {
  const snapshot = clone({ ...workspace.active, completedSteps })
  snapshot.updatedAt = new Date().toISOString()
  const archived = [...workspace.archived]
  const index = workspace.archived.findIndex((item) => item.id === snapshot.id)
  if (index >= 0) archived[index] = snapshot
  else archived.unshift(snapshot)
  commit(workspace, open ?? workspace.active, archived, open ? open.completedSteps : completedSteps)
  return snapshot
}

export function resetActive(workspace) {
  archiveActive(workspace, { open: createProject() })
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('이 브라우저는 이미지 저장소를 지원하지 않습니다.'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(IMAGE_STORE)) db.createObjectStore(IMAGE_STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('다른 탭에서 이미지 저장소를 사용 중입니다. 다른 탭을 닫고 다시 시도하세요.'))
  })
}

export async function putImage(id, file) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE, 'readwrite')
    tx.objectStore(IMAGE_STORE).put({ id, blob: file, name: file.name, type: file.type, updatedAt: Date.now() })
    tx.oncomplete = () => { db.close(); resolve(id) }
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('이미지 저장이 중단되었습니다.')) }
  })
}

export async function getImage(id) {
  if (!id) return null
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IMAGE_STORE, 'readonly')
    const request = tx.objectStore(IMAGE_STORE).get(id)
    request.onsuccess = () => resolve(request.result?.blob || null)
    tx.oncomplete = () => db.close()
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('이미지 읽기가 중단되었습니다.')) }
  })
}

export function validateImage(file) {
  const allowed = ['image/jpeg', 'image/png', 'image/webp']
  if (!file) return '이미지 파일을 선택해 주세요.'
  if (!allowed.includes(file.type)) return 'JPG, PNG, WebP 형식만 등록할 수 있습니다.'
  if (file.size > 5 * 1024 * 1024) return '이미지는 5MB 이하로 등록해 주세요.'
  return ''
}

export async function imageSignatureMatches(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const has = (offset, sequence) => sequence.every((byte, index) => bytes[offset + index] === byte)
  if (file.type === 'image/jpeg') return has(0, [255, 216, 255])
  if (file.type === 'image/png') return has(0, [137, 80, 78, 71, 13, 10, 26, 10])
  if (file.type === 'image/webp') return has(0, [82, 73, 70, 70]) && has(8, [87, 69, 66, 80])
  return false
}

export { STORAGE_KEY }
