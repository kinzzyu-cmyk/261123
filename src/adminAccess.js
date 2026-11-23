const configuredAdminUids = (import.meta.env.VITE_FIREBASE_ADMIN_UIDS || '')
  .split(/[;,\n]/)
  .map((uid) => uid.trim())
  .filter((uid) => uid && !uid.toUpperCase().startsWith('YOUR_ADMIN_UID'))

const adminUidSet = new Set(configuredAdminUids)

export const adminUids = Object.freeze([...adminUidSet])
export const hasConfiguredAdmins = adminUidSet.size > 0

export function isAdminUid(uid) {
  return typeof uid === 'string' && adminUidSet.has(uid.trim())
}

export function isAdminUser(user) {
  return Boolean(user && isAdminUid(user.uid))
}
