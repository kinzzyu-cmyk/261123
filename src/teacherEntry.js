function showGate(message, href, text) {
  document.querySelector('.teacher-access-spinner').hidden = true
  document.querySelector('#teacher-access-check h1').textContent = '마음돌보기 교사 기록'
  document.querySelector('#teacher-access-message').textContent = message
  const link = document.querySelector('#teacher-access-link')
  link.href = href
  link.textContent = text
  link.hidden = false
}

async function openLegacyDashboard() {
  if (!__FIREBASE_ACCESS_ENABLED__) {
    location.replace('./index.html#teacher')
    return
  }
  try {
    const [{ auth }, { isAdminUser }] = await Promise.all([import('./firebaseConfig.js'), import('./adminAccess.js')])
    await auth?.authStateReady()
    if (!auth?.currentUser) {
      showGate('기존 교사 기록을 열려면 등록된 관리자 계정으로 로그인하세요.', './index.html#teacher', '오늘의 핏에서 로그인')
      return
    }
    if (!isAdminUser(auth.currentUser)) {
      showGate('이 계정에는 기존 마음돌보기 기록에 접근할 권한이 없습니다.', './index.html#teacher', '오늘의 핏으로 이동')
      return
    }
    await import('./admin.js')
  } catch {
    showGate('관리자 상태를 확인하지 못했습니다. 연결을 확인한 뒤 다시 시도하세요.', './teacherMonitor.html', '다시 시도')
  }
}

void openLegacyDashboard()
