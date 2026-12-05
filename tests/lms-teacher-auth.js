import { getApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'

export function getEmulatedLmsUser() {
  return getAuth(getApp('todays-fit-lms')).currentUser
}

// Imported by the browser runner only against the loopback emulator fixture.
export async function signInEmulatedTeacher(googleToken) {
  const auth = getAuth(getApp('todays-fit-lms'))
  await auth.authStateReady()
  await signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify(googleToken)))
}
