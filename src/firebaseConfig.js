import { getApp, getApps, initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { webSettings as settings } from './firebaseWebConfig.js'

export const firebaseConfig = settings.config
export const missingFirebaseEnvKeys = settings.missing

export const isFirebaseConfigured = missingFirebaseEnvKeys.length === 0

export const firebaseApp = isFirebaseConfigured
  ? (getApps().some(app => app.name === '[DEFAULT]') ? getApp() : initializeApp(firebaseConfig))
  : null

export const auth = firebaseApp ? getAuth(firebaseApp) : null
