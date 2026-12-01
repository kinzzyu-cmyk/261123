const firebaseFields = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
  measurementId: 'VITE_FIREBASE_MEASUREMENT_ID',
}

function isConfigured(value) {
  const normalized = value.toUpperCase()
  return value && !normalized.startsWith('YOUR_') && !normalized.includes('YOUR_PROJECT_ID')
}

export function firebaseSettings(environment) {
  const config = Object.fromEntries(Object.entries(firebaseFields).map(([field, key]) => [field, environment[key]?.trim() ?? '']))
  const missing = Object.entries(firebaseFields)
    .filter(([field]) => !['storageBucket', 'measurementId'].includes(field) && !isConfigured(config[field]))
    .map(([, key]) => key)
  const preference = environment.VITE_TODAYS_FIT_GOOGLE_AUTH?.trim().toLowerCase()
  return { config, missing, enabled: preference !== 'false' && missing.length === 0 }
}
