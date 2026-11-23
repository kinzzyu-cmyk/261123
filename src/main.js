import './style.css'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  auth,
  isFirebaseConfigured,
  missingFirebaseEnvKeys,
} from './firebaseConfig.js'
import { isAdminUser } from './adminAccess.js'

const googleLoginButton = document.querySelector('#google-login-button')
const logoutButton = document.querySelector('#logout-button')
const signedOutView = document.querySelector('#signed-out-view')
const signedInView = document.querySelector('#signed-in-view')
const roleActions = document.querySelector('#role-actions')
const authStatus = document.querySelector('#auth-status')
const userPhoto = document.querySelector('#user-photo')
const userInitial = document.querySelector('#user-initial')
const userName = document.querySelector('#user-name')
const userEmail = document.querySelector('#user-email')
const teacherMonitorLink = document.querySelector('#teacher-monitor-link')

const isHomePage = Boolean(googleLoginButton && signedOutView && signedInView && roleActions)

function setAuthStatus(message = '', type = '') {
  if (!authStatus) return
  authStatus.textContent = message
  authStatus.className = `auth-status${type ? ` is-${type}` : ''}`
}

function setLoginLoading(isLoading) {
  if (!googleLoginButton) return
  googleLoginButton.disabled = isLoading
  googleLoginButton.classList.toggle('is-loading', isLoading)
  const label = googleLoginButton.querySelector('span')
  if (label) label.textContent = isLoading ? 'Google 계정을 확인하고 있어요…' : 'Google 계정으로 로그인'
}

function showSignedOut() {
  signedOutView.hidden = false
  signedInView.hidden = true
  roleActions.hidden = true
  teacherMonitorLink.hidden = true
  roleActions.classList.remove('has-single-action')
}

function showSignedIn(user) {
  const displayName = user.displayName?.trim() || '마음봄 사용자'
  const isAdmin = isAdminUser(user)
  userName.textContent = `${displayName}님, 반가워요!`
  userEmail.textContent = user.email || ''
  userInitial.textContent = displayName.slice(0, 1)

  if (user.photoURL) {
    userPhoto.src = user.photoURL
    userPhoto.alt = `${displayName}님의 프로필 사진`
    userPhoto.hidden = false
    userInitial.hidden = true
  } else {
    userPhoto.removeAttribute('src')
    userPhoto.hidden = true
    userInitial.hidden = false
  }

  signedOutView.hidden = true
  signedInView.hidden = false
  teacherMonitorLink.hidden = !isAdmin
  roleActions.classList.toggle('has-single-action', !isAdmin)
  roleActions.hidden = false
  setAuthStatus('')
}

function getAuthErrorMessage(error) {
  const messages = {
    'auth/popup-closed-by-user': '로그인 창이 닫혔어요. 다시 시도해 주세요.',
    'auth/popup-blocked': '브라우저가 로그인 팝업을 차단했어요. 팝업을 허용해 주세요.',
    'auth/cancelled-popup-request': '진행 중인 로그인 요청이 취소되었어요.',
    'auth/network-request-failed': '네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
    'auth/unauthorized-domain': '현재 도메인이 Firebase 승인된 도메인에 등록되지 않았어요.',
    'auth/operation-not-allowed': 'Firebase Console에서 Google 로그인을 먼저 활성화해 주세요.',
    'auth/account-exists-with-different-credential': '같은 이메일로 가입된 다른 로그인 방식이 있어요.',
  }

  return messages[error?.code] || '로그인 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}

function initializeHomeAuth() {
  if (!isHomePage) return
  showSignedOut()

  if (!isFirebaseConfigured || !auth) {
    googleLoginButton.disabled = true
    setAuthStatus(
      `.env.local에서 Firebase 설정값을 입력해 주세요. (${missingFirebaseEnvKeys.join(', ')})`,
      'error',
    )
    return
  }

  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })

  googleLoginButton.addEventListener('click', async () => {
    setLoginLoading(true)
    setAuthStatus('Google 로그인 창을 열고 있어요…', 'loading')

    try {
      await signInWithPopup(auth, provider)
    } catch (error) {
      setAuthStatus(getAuthErrorMessage(error), 'error')
    } finally {
      setLoginLoading(false)
    }
  })

  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true
    setAuthStatus('로그아웃하고 있어요…', 'loading')

    try {
      await signOut(auth)
    } catch {
      setAuthStatus('로그아웃하지 못했어요. 다시 시도해 주세요.', 'error')
    } finally {
      logoutButton.disabled = false
    }
  })

  onAuthStateChanged(
    auth,
    (user) => {
      if (user) {
        showSignedIn(user)
      } else {
        showSignedOut()
        setAuthStatus('Google 계정으로 로그인하면 활동을 시작할 수 있어요.')
      }
    },
    () => {
      showSignedOut()
      setAuthStatus('로그인 상태를 확인하지 못했어요. 페이지를 새로고침해 주세요.', 'error')
    },
  )
}

initializeHomeAuth()
