import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { boundedArray, denied, HttpError, id, invalid, text } from './model.mjs'

const derive = promisify(scrypt)
const clock = () => FieldValue.serverTimestamp()
export const normalizeStudentCode = value => typeof value === 'string' ? value.trim().toUpperCase() : ''
export const validStudentCode = value => /^FIT-(?:[A-Z0-9]{2,24}|[A-Z0-9]{1,14}-[A-Z0-9]{3,10})$/.test(value)
const wrongLogin = () => { throw new HttpError(401, '학습자 코드 또는 인증 PIN을 확인해 주세요.') }
const pinKey = (secret, value) => createHmac('sha256', secret).update(value).digest()
const invalidSessionCodes = new Set([
  'auth/argument-error', 'auth/invalid-id-token', 'auth/id-token-expired',
  'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found',
])

async function pinDigest(secret, pin, salt) {
  return derive(pinKey(secret, 'pin:' + pin), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 ** 2 })
}

async function issuePin(secret, issuedPins) {
  let pin
  do { pin = String(randomInt(100000000000, 1000000000000)) }
  while (issuedPins?.has(pin))
  issuedPins?.add(pin)
  const salt = randomBytes(16).toString('hex')
  return { pin, salt, digest: (await pinDigest(secret, pin, salt)).toString('hex') }
}

async function reserveAttempt(db, secret, code, ip) {
  const now = Date.now()
  const period = 15 * 60 * 1000
  const shards = 6
  const first = pinKey(secret, 'limit-shard:' + code)[0] % shards
  const limits = db.collection('todaysFitLoginLimits')
  const limitRef = key => limits.doc(pinKey(secret, 'limit:' + key).toString('hex'))
  const codeRef = limitRef('code:' + code)
  const tooMany = () => new HttpError(429, '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.')
  const window = snap => {
    const item = snap.data()
    return item?.endsAt?.toMillis() > now ? item : { count: 0, endsAt: Timestamp.fromMillis(now + period) }
  }
  // Split the shared school-IP quota across six documents (6 × 15 = 90).
  // Try the other slots if one is full; the per-code counter stays global.
  for (let offset = 0; offset < shards; offset++) {
    const ipRef = limitRef(`ip:${ip}:${(first + offset) % shards}`)
    const reserved = await db.runTransaction(async tx => {
      const [codeSnap, ipSnap] = await tx.getAll(codeRef, ipRef)
      const codeLimit = window(codeSnap)
      const ipLimit = window(ipSnap)
      if (codeLimit.count >= 8) throw tooMany()
      if (ipLimit.count >= 15) return false
      tx.set(codeRef, { count: codeLimit.count + 1, endsAt: codeLimit.endsAt })
      tx.set(ipRef, { count: ipLimit.count + 1, endsAt: ipLimit.endsAt })
      return true
    }, { maxAttempts: 8 })
    if (reserved) return
  }
  throw tooMany()
}

export async function loginStudent({ db, auth, pepper }, data, ip) {
  if (!ip) throw new HttpError(503, '인증 서버를 사용할 수 없습니다.')
  const code = normalizeStudentCode(data.code)
  const validCode = validStudentCode(code)
  await reserveAttempt(db, pepper, validCode ? code : 'invalid-format', ip)
  const credential = validCode ? (await db.collection('todaysFitCredentials').doc(code).get()).data() : null
  const pin = typeof data.pin === 'string' && /^\d{12}$/.test(data.pin) ? data.pin : 'invalid'
  const digest = await pinDigest(pepper, pin, credential?.salt ?? '00000000000000000000000000000000')
  if (!credential || pin === 'invalid' || !/^[a-f0-9]{64}$/i.test(credential.digest) ||
    !timingSafeEqual(digest, Buffer.from(credential.digest, 'hex'))) wrongLogin()
  const profile = (await db.collection('todaysFitUsers').doc(credential.uid).get()).data()
  if (profile?.active !== true || profile.studentCode !== code || credential.authVersion !== profile.authVersion) wrongLogin()
  try {
    // Firebase can provision a missing UID when a client exchanges a custom token.
    if ((await auth.getUser(credential.uid)).disabled) wrongLogin()
  } catch (error) {
    if (error.code === 'auth/user-not-found') wrongLogin()
    throw error
  }
  return { token: await auth.createCustomToken(credential.uid, { fitVersion: profile.authVersion }) }
}

export async function identify({ db, auth }, header) {
  const token = header?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) throw new HttpError(401, '로그인이 필요합니다.')
  let claims
  try {
    claims = await auth.verifyIdToken(token, true)
  } catch (error) {
    if (invalidSessionCodes.has(error.code)) throw new HttpError(401, '로그인이 만료되었거나 계정에 접근할 수 없습니다. 다시 로그인해 주세요.')
    throw error
  }
  if (claims.firebase?.sign_in_provider === 'google.com') {
    const role = (await db.collection('todaysFitTeacherRoles').doc(claims.uid).get()).data()
    if (role?.active !== true) throw new HttpError(403, '이 Google 계정은 오늘의 핏 교사로 승인되지 않았습니다. 담당 운영자에게 문의하세요.')
    return { role: 'teacher', uid: claims.uid, alias: role.alias ?? '교사' }
  }
  if (claims.firebase?.sign_in_provider === 'custom') {
    if (!Number.isSafeInteger(claims.fitVersion) || claims.fitVersion < 1) denied()
    const profile = (await db.collection('todaysFitUsers').doc(claims.uid).get()).data()
    if (profile?.active !== true || profile.authVersion !== claims.fitVersion) denied()
    return { ...profile, role: 'student', uid: claims.uid }
  }
  denied()
}

export async function assignedClass(db, actor, classId) {
  if (actor.role !== 'teacher') denied()
  const snap = await db.collection('todaysFitClasses').doc(id(classId)).get()
  if (!snap.exists || !Array.isArray(snap.data().teacherUids) || !snap.data().teacherUids.includes(actor.uid)) denied()
  return { id: snap.id, ...snap.data() }
}

export async function accessProject(db, actor, projectId) {
  const ref = db.collection('todaysFitProjects').doc(id(projectId))
  const snap = await ref.get()
  if (!snap.exists) denied()
  const project = { ...snap.data(), id: snap.id }
  if (actor.role === 'teacher') await assignedClass(db, actor, project.classId)
  else if (project.ownerUid !== actor.uid || project.classId !== actor.classId) denied()
  return { ref, project }
}

export async function createClass(db, actor, data) {
  if (actor.role !== 'teacher') denied()
  const name = text(data.name, 80, true).trim()
  const prefix = text(data.prefix, 14, true).trim().toUpperCase()
  if (!/^[A-Z0-9]{1,14}$/.test(prefix)) invalid('학급 코드에는 영문과 숫자만 입력하세요.')
  const ref = await db.collection('todaysFitClasses').add({ name, prefix, teacherUids: [actor.uid], createdAt: clock() })
  return { id: ref.id, name, prefix }
}

export async function classesFor(db, actor) {
  if (actor.role !== 'teacher') denied()
  const result = await db.collection('todaysFitClasses').where('teacherUids', 'array-contains', actor.uid).get()
  return result.docs.map(snap => ({ id: snap.id, name: snap.data().name, prefix: snap.data().prefix }))
}

function registrationRow(group, row) {
  const alias = text(row.alias ?? '', 40).trim()
  const grade = Number(row.grade)
  if (![1, 2, 3].includes(grade)) invalid('학년은 1, 2, 3 중 하나여야 합니다.')
  const number = text(row.number ?? '', 20)
  const studentCode = normalizeStudentCode(row.code) || `FIT-${group.prefix}-${randomInt(100000, 1000000)}`
  if (!validStudentCode(studentCode)) invalid('학습자 코드 형식을 확인하세요.')
  return { alias, grade, number, code: studentCode, studentCode }
}

async function preflightStudents(db, group, input) {
  const rows = boundedArray(input, 50)
  if (!rows.length) invalid('등록할 학생을 입력하세요.')
  const prepared = rows.map((row, index) => {
    try { return { row: index + 1, ...registrationRow(group, row ?? {}) } }
    catch (error) { return { row: index + 1, error: error instanceof HttpError ? error.message : '입력 내용을 확인해 주세요.' } }
  })
  const counts = new Map()
  for (const item of prepared) if (!item.error) counts.set(item.studentCode, (counts.get(item.studentCode) ?? 0) + 1)
  const unique = [...new Set(prepared.filter(item => !item.error).map(item => item.studentCode))]
  const existing = unique.length ? await db.getAll(...unique.map(code => db.collection('todaysFitCredentials').doc(code))) : []
  const existingCodes = new Set(existing.filter(doc => doc.exists).map(doc => doc.id))
  return prepared.map(item => {
    if (item.error) return item
    if (counts.get(item.studentCode) > 1) return { ...item, error: '입력 목록에 중복된 학습자 코드입니다.' }
    if (existingCodes.has(item.studentCode)) return { ...item, error: '이미 발급된 학습자 코드입니다. 기존 계정은 변경하지 않았습니다.' }
    return item
  })
}

export async function checkStudentCodes({ db }, actor, data) {
  const group = await assignedClass(db, actor, data.classId)
  const rows = await preflightStudents(db, group, data.students)
  return { results: rows.map(({ row, studentCode, error }) => ({ row, studentCode, available: !error, ...(error ? { error } : {}) })) }
}

async function register({ db, auth, pepper }, group, row, issuedPins) {
  const { alias, grade, number, studentCode } = registrationRow(group, row)
  const { pin, digest, salt } = await issuePin(pepper, issuedPins)
  const user = await auth.createUser({ uid: 'fit-' + randomBytes(16).toString('hex') })
  const credentialRef = db.collection('todaysFitCredentials').doc(studentCode)
  const studentRef = db.collection('todaysFitUsers').doc(user.uid)
  try {
    const batch = db.batch()
    batch.create(credentialRef, { uid: user.uid, digest, salt, authVersion: 1 })
    batch.create(studentRef, {
      studentCode, alias, grade, number, active: true, classId: group.id, authVersion: 1,
      activeProjectId: '', createdAt: clock(),
    })
    await batch.commit()
  } catch (error) {
    const duplicate = [6, 'already-exists'].includes(error.code)
    const rejected = [3, 7, 9, 16, 'invalid-argument', 'permission-denied', 'failed-precondition', 'unauthenticated'].includes(error.code)
    if (rejected) {
      await auth.deleteUser(user.uid).catch(() => {})
    } else {
      // A timeout or retry can leave a committed batch. Keep its linked Auth UID.
      const result = await db.getAll(credentialRef, studentRef).catch(() => null)
      if (result?.[0].data()?.uid === user.uid && result[1].data()?.studentCode === studentCode) return { studentCode, pin }
      if (duplicate && result && !result[1].exists && result[0].data()?.uid !== user.uid) {
        await auth.deleteUser(user.uid).catch(() => {})
        throw new HttpError(409, '이미 발급된 학습자 코드입니다. 다른 코드를 사용하세요.')
      }
    }
    throw error
  }
  return { studentCode, pin }
}

export async function registerStudents(services, actor, data) {
  const group = await assignedClass(services.db, actor, data.classId)
  const checked = await preflightStudents(services.db, group, data.students)
  if (checked.some(item => item.error)) {
    return { results: checked.map(({ row, studentCode, error }) => ({ row, studentCode, ...(error ? { error } : { error: '중복 또는 입력 오류를 먼저 해결해 주세요.' }) })) }
  }
  const results = new Array(checked.length)
  const issuedPins = new Set()
  for (let offset = 0; offset < checked.length; offset += 5) {
    await Promise.all(checked.slice(offset, offset + 5).map(async (row, batchIndex) => {
      const index = offset + batchIndex
      try { results[index] = { row: index + 1, ...await register(services, group, row, issuedPins) } }
      catch (error) {
        if (!(error instanceof HttpError)) console.error('fit-lms student registration failed', error.code ?? error.name)
        results[index] = { row: index + 1, error: error instanceof HttpError ? error.message : '등록에 실패했습니다. 설정을 확인하세요.' }
      }
    }))
  }
  return { results }
}

export async function manageStudent({ db, auth, pepper }, actor, data) {
  const ref = db.collection('todaysFitUsers').doc(id(data.uid))
  const profile = (await ref.get()).data()
  if (!profile) denied()
  await assignedClass(db, actor, profile.classId)
  if (!['reset', 'enable', 'disable'].includes(data.operation)) invalid('계정 변경 유형을 확인하세요.')
  const pin = data.operation === 'reset' ? await issuePin(pepper) : null
  const authUser = await auth.getUser(ref.id)
  const changesAuthState = !pin
  const disabled = data.operation === 'disable'
  if (changesAuthState) await auth.updateUser(ref.id, { disabled })
  try {
    await db.runTransaction(async tx => {
      const fresh = (await tx.get(ref)).data()
      if (fresh?.classId !== profile.classId || fresh.studentCode !== profile.studentCode) denied()
      const authVersion = fresh.authVersion + 1
      const active = pin ? fresh.active : data.operation === 'enable'
      tx.update(ref, { active, authVersion, updatedAt: clock() })
      tx.update(db.collection('todaysFitCredentials').doc(fresh.studentCode), {
        authVersion, ...(pin ? { digest: pin.digest, salt: pin.salt } : {}),
      })
    })
  } catch (error) {
    if (changesAuthState) await auth.updateUser(ref.id, { disabled: authUser.disabled }).catch(() => {})
    throw error
  }
  // The Firestore version check invalidates LMS access even if Auth revocation fails.
  await auth.revokeRefreshTokens(ref.id).catch(error => {
    console.error('fit-lms token revocation failed', error.code ?? error.name)
  })
  return pin ? { studentCode: profile.studentCode, pin: pin.pin } : { active: data.operation === 'enable' }
}
