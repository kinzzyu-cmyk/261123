import { getApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider, signInWithCredential } from 'firebase/auth'

// Imported by the browser runner only against the loopback emulator fixture.
export async function signInEmulatedTeacher() {
  const { googleToken } = await (await fetch('/__test-teacher')).json()
  await signInWithCredential(getAuth(getApp('todays-fit-lms')), GoogleAuthProvider.credential(JSON.stringify(googleToken)))
}
