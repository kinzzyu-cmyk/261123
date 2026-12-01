import { initializeApp } from 'firebase/app'
import { browserPopupRedirectResolver, browserSessionPersistence, GoogleAuthProvider, initializeAuth,
  onAuthStateChanged, signInWithCustomToken, signInWithPopup, signOut, connectAuthEmulator } from 'firebase/auth'
import { webSettings } from '../firebaseWebConfig.js'

const endpoint = '/.netlify/functions/fit-lms'
export const loopback = hostname => ['localhost', '127.0.0.1', '[::1]'].includes(hostname)

export function connectLms(onSession, onFailure) {
  const app = initializeApp(webSettings.config, 'todays-fit-lms')
  const auth = initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver })
  if (import.meta.env.MODE === 'lms-emulator' && loopback(location.hostname) && webSettings.config.projectId === 'demo-todays-fit') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  }

  async function request(action, data = {}, { user = auth.currentUser, file, timeout = action === 'students.register' ? 65000 : 12000 } = {}) {
    const query = new URLSearchParams({ action, ...(file ? data : {}) })
    const headers = { 'Content-Type': file?.type ?? 'application/json' }
    if (user) headers.Authorization = 'Bearer ' + await user.getIdToken()
    let response
    try {
      response = await fetch(`${endpoint}?${query}`, {
        method: 'POST', headers, body: file ?? JSON.stringify(data), cache: 'no-store', signal: AbortSignal.timeout(timeout),
      })
    } catch {
      throw new Error('학교 학습 서버에 응답이 없습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.')
    }
    if (response.ok && action === 'asset.get') return response.blob()
    const body = await response.json().catch(() => null)
    if (response.ok && body) return body
    const missingFunction = !body && [200, 404, 405].includes(response.status)
    throw Object.assign(new Error(body?.error ?? (missingFunction
      ? '학습 서버 함수를 찾을 수 없습니다. Netlify 배포 주소 또는 Netlify Dev에서 열어 주세요.'
      : '학교 학습 서버에 연결하지 못했습니다. 연결을 확인하거나 담당 교사에게 문의하세요.')),
    { status: response.ok ? 503 : response.status })
  }

  function upload(data, file, progress) {
    return auth.currentUser.getIdToken().then(token => new Promise((resolve, reject) => {
      const query = new URLSearchParams({ action: 'asset.upload', ...data })
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${endpoint}?${query}`)
      xhr.setRequestHeader('Authorization', 'Bearer ' + token)
      xhr.setRequestHeader('Content-Type', file.type)
      xhr.timeout = 45000
      xhr.upload.onprogress = event => {
        if (event.lengthComputable) progress(Math.min(99, Math.round(event.loaded / event.total * 100)))
      }
      xhr.onload = () => {
        let result
        try { result = JSON.parse(xhr.responseText) } catch { /* proxy error */ }
        if (xhr.status >= 200 && xhr.status < 300 && result?.imageId) { progress(100); resolve(result) }
        else reject(Object.assign(new Error(result?.error ?? '이미지 업로드에 실패했습니다.'), { status: xhr.status }))
      }
      xhr.onerror = xhr.ontimeout = () => reject(new Error('이미지 업로드 중 연결이 끊겼습니다.'))
      xhr.send(file)
    }))
  }

  let verification
  function confirmSession(user, retry = false) {
    if (!user) return
    if (verification?.user === user && (!retry || verification.pending || verification.verified)) return verification.result
    const check = { user, pending: true }
    verification = check
    check.result = (async () => {
      try {
        const session = await request('session', {}, { user })
        const detail = session.role === 'student' ? await request('projects.open', {}, { user }) : null
        if (verification === check && auth.currentUser === user) {
          onSession(session, detail)
          check.verified = true
        }
      } catch (error) {
        if (verification !== check || auth.currentUser !== user) return
        if ([401, 403].includes(error.status)) {
          check.denial = error
          try { await signOut(auth) }
          catch { if (verification === check) onFailure(error) }
        } else {
          onFailure(error, { retry: true })
        }
      }
    })().finally(() => { check.pending = false })
    return check.result
  }

  onAuthStateChanged(auth, user => {
    if (user) { void confirmSession(user); return }
    const denial = verification?.denial
    verification = undefined
    if (denial) onFailure(denial)
    else onSession(null)
  })

  return {
    request, upload,
    async studentLogin(code, pin) {
      const { token } = await request('login', { code, pin }, { user: null })
      const { user } = await signInWithCustomToken(auth, token)
      await confirmSession(user, true)
    },
    async teacherLogin() {
      const { user } = await signInWithPopup(auth, new GoogleAuthProvider())
      await confirmSession(user, true)
    },
    retrySession: () => confirmSession(auth.currentUser, true),
    logout: () => signOut(auth),
  }
}
