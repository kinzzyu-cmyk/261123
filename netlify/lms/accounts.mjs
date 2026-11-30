import { createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { FieldValue, Timestamp } from 'firebase-admin/firestore'
import { boundedArray, denied, HttpError, id, invalid, text } from './model.mjs'

const derive = promisify(scrypt)
const clock = () => FieldValue.serverTimestamp()
const normalizeCode = value => typeof value === 'string' ? value.trim().toUpperCase() : ''
const codePattern = /^FIT-[A-Z0-9]{1,14}-[A-Z0-9]{3,10}$/
const wrongLogin = () => { throw new HttpError(401, '학습자 코드 또는 인증 PIN을 확인해 주세요.') }
const pinKey = (secret, value) => createHmac('sha256', secret).update(value).digest()
const invalidSessionCodes = new Set([
  'auth/argument-error', 'auth/invalid-id-token', 'auth/id-token-expired',
  'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found',
])

async function pinDigest(secret, pin, salt) {
  return derive(pinKey(secret, 'pin:' + pin), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 48 * 1024 ** 2 })
}

async function issuePin(secret) {
  const pin = String(randomInt(100000000000, 1000000000000))
  const salt = randomBytes(16).toString('hex')
  return { pin, salt, digest: (await pinDigest(secret, pin, salt)).toString('hex') }
}

async function reserveAttempt(db, secret, code, ip) {
  const now = Date.now()
  const period = 15 * 60 * 1000
  const keys = [[`ip:${ip}`, 90], [`code:${code}`, 8]]
  const refs = keys.map(([key]) => db.collection('todaysFitLoginLimits').doc(pinKey(secret, 'limit:' + key).toString('hex')))
  await db.runTransaction(async tx => {
    const snaps = await tx.getAll(...refs)
    for (const [index, ref] of refs.entries()) {
      const item = snaps[index].data()
      const active = item?.endsAt?.toMillis() > now
      const count = active ? item.count : 0
      if (count >= keys[index][1]) throw new HttpError(429, '로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.')
      tx.set(ref, { count: count + 1, endsAt: active ? item.endsAt : Timestamp.fromMillis(now + period) })
    }
  })
}

export async function loginStudent({ db, auth, pepper }, data, ip) {
  if (!ip) throw new HttpError(503, '인증 서버를 사용할 수 없습니다.')
  const code = normalizeCode(data.code)
  const validCode = codePattern.test(code)
  await reserveAttempt(db, pepper, validCode ? code : 'invalid-format', ip)
  const credential = validCode ? (await db.collection('todaysFitCredentials').doc(code).get()).data() : null
  const pin = typeof data.pin === 'string' && /^\d{12}$/.test(data.pin) ? data.pin : 'invalid'
  const digest = await pinDigest(pepper, pin, credential?.salt ?? '00000000000000000000000000000000')
  if (!credential || pin === 'invalid' || !timingSafeEqual(digest, Buffer.from(credential.digest, 'hex'))) wrongLogin()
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
    const profile = (await db.collection('todaysFitUsers').doc(claims.uid).get()).data()
    if (profile?.active !== true || profile.authVersion !== claims.fitVersion) denied()
    return { ...profile, role: 'student', uid: claims.uid }
  }
  denied()
}

export async function assignedClass(db, actor, classId) {
  if (actor.role !== 'teacher') denied()
  const snap = await db.collection('todaysFitClasses').doc(id(classId)).get()
  if (!snap.exists || !snap.data().teacherUids.includes(actor.uid)) denied()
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

async function register({ db, auth, pepper }, group, row) {
  const alias = text(row.alias ?? '', 40).trim()
  const grade = Number(row.grade)
  if (![1, 2, 3].includes(grade)) invalid('학년은 1, 2, 3 중 하나여야 합니다.')
  const number = text(row.number ?? '', 20)
  const studentCode = normalizeCode(row.code) || `FIT-${group.prefix}-${randomInt(100000, 1000000)}`
  if (!codePattern.test(studentCode)) invalid('학습자 코드 형식을 확인하세요.')
  const { pin, digest, salt } = await issuePin(pepper)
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
  const rows = boundedArray(data.students, 25)
  if (!rows.length) invalid('등록할 학생을 입력하세요.')
  const results = []
  for (const [index, row] of rows.entries()) {
    try { results.push({ row: index + 1, ...await register(services, group, row ?? {}) }) }
    catch (error) {
      if (!(error instanceof HttpError)) console.error('fit-lms student registration failed', error.code ?? error.name)
      results.push({ row: index + 1, error: error instanceof HttpError ? error.message : '등록에 실패했습니다. 설정을 확인하세요.' })
    }
  }
  return { results }
}

export async function manageStudent({ db, pepper }, actor, data) {
  const ref = db.collection('todaysFitUsers').doc(id(data.uid))
  const profile = (await ref.get()).data()
  if (!profile) denied()
  await assignedClass(db, actor, profile.classId)
  if (!['reset', 'enable', 'disable'].includes(data.operation)) invalid('계정 변경 유형을 확인하세요.')
  const pin = data.operation === 'reset' ? await issuePin(pepper) : null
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
  return pin ? { studentCode: profile.studentCode, pin: pin.pin } : { active: data.operation === 'enable' }
}
