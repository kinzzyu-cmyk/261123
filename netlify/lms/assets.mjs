import { imageSignatureMatches } from '../../src/projectStore.js'
import { accessProject } from './accounts.mjs'
import { denied, editable, HttpError, cloudImageId, invalid } from './model.mjs'
import { assertStudent, profileRef, serverTime } from './projects.mjs'

const maxBytes = 3 * 1024 * 1024
const types = new Set(['image/jpeg', 'image/png', 'image/webp'])
const pathFor = (project, fileId) => `todays-fit/${project.ownerUid}/${project.id}/works/${fileId}`

export function optionalBucket(app, name) {
  const bucketName = name?.trim()
  if (!bucketName) return {}
  let bucket
  return { async getBucket() {
    bucket ??= import('firebase-admin/storage').then(({ getStorage }) => getStorage(app).bucket(bucketName))
    return bucket
  } }
}

async function requireBucket(getBucket) {
  if (!getBucket) throw new HttpError(501, '학교 서버의 이미지 보관이 꺼져 있습니다.')
  try { return await getBucket() }
  catch { throw new HttpError(503, '학교 서버의 이미지 보관을 사용할 수 없습니다.') }
}

export async function uploadAsset({ db, getBucket }, actor, data, request) {
  if (actor.role !== 'student') denied()
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const fileId = cloudImageId(data.fileId)
  const type = request.headers.get('content-type')
  if (!fileId || !types.has(type)) invalid('JPG, PNG, WebP 이미지를 선택하세요.')
  const length = Number(request.headers.get('content-length'))
  if (length > maxBytes) throw new HttpError(413, '이미지는 최대 3MB입니다.')
  const bytes = Buffer.from(await request.arrayBuffer())
  if (bytes.length > maxBytes) throw new HttpError(413, '이미지는 최대 3MB입니다.')
  if (!await imageSignatureMatches(new Blob([bytes], { type }))) invalid('파일 형식과 실제 이미지 내용이 다릅니다.')
  const bucket = await requireBucket(getBucket)
  const asset = ref.collection('assets').doc(fileId)
  const path = pathFor(project, fileId)
  const object = bucket.file(path)
  await db.runTransaction(async tx => {
    const [root, owner, record] = await tx.getAll(ref, profileRef(db, actor.uid), asset)
    assertStudent(owner.data(), actor)
    if (!editable(root.data().status)) throw new HttpError(409, '현재 상태에서는 이미지를 수정할 수 없습니다.')
    if (record.exists) throw new HttpError(409, '이미 등록된 이미지입니다.')
    if (root.data().assetCount >= 60) throw new HttpError(409, '프로젝트 이미지 한도에 도달했습니다.')
    tx.create(asset, { ownerUid: actor.uid, projectId: project.id, path, type, size: bytes.length, state: 'pending', createdAt: serverTime() })
    tx.update(ref, { assetCount: root.data().assetCount + 1 })
  })
  try {
    await object.save(bytes, {
      resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
      metadata: { contentType: type, cacheControl: 'private, no-store' },
    })
    await asset.update({ state: 'ready', updatedAt: serverTime() })
    return { imageId: fileId }
  } catch (error) {
    // 성공 여부를 알 수 없는 업로드는 별도로 남겨 재사용과 공개를 차단합니다.
    await asset.update({ state: 'failed', updatedAt: serverTime() }).catch(() => {})
    throw error
  }
}

export async function downloadAsset({ db, getBucket }, actor, data) {
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const fileId = cloudImageId(data.fileId)
  if (!fileId) invalid('이미지가 지정되지 않았습니다.')
  const asset = (await ref.collection('assets').doc(fileId).get()).data()
  const path = pathFor(project, fileId)
  if (asset?.state !== 'ready' || asset.path !== path || !types.has(asset.type)) denied()
  const bucket = await requireBucket(getBucket)
  const [bytes] = await bucket.file(path).download()
  return new Response(bytes, { headers: {
    'Content-Type': asset.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } })
}

export async function removeAsset({ db, getBucket }, actor, data) {
  if (actor.role !== 'student') denied()
  const { ref, project } = await accessProject(db, actor, data.projectId)
  const fileId = cloudImageId(data.fileId)
  if (!fileId) invalid('이미지가 지정되지 않았습니다.')
  const bucket = await requireBucket(getBucket)
  const asset = ref.collection('assets').doc(fileId)
  const path = pathFor(project, fileId)
  const deletable = await db.runTransaction(async tx => {
    const [root, owner, stored, first, studio] = await tx.getAll(ref, profileRef(db, actor.uid), asset,
      ref.collection('stages').doc('first-fit'), ref.collection('stages').doc('studio'))
    assertStudent(owner.data(), actor)
    if (!editable(root.data().status)) denied()
    const item = stored.data()
    if (!item || item.path !== path || item.retained || !['ready', 'failed', 'deleting'].includes(item.state)) return false
    if (first.data()?.payload.firstFit.imageId === fileId || studio.data()?.payload.imageId === fileId ||
      studio.data()?.payload.works.some(work => work.imageId === fileId)) return false
    tx.update(asset, { state: 'deleting' })
    return true
  })
  if (!deletable) return { removed: false }
  await bucket.file(path).delete({ ignoreNotFound: true })
  await db.runTransaction(async tx => {
    const [root, current] = await tx.getAll(ref, asset)
    if (!current.exists) return
    tx.delete(asset)
    tx.update(ref, { assetCount: Math.max(0, root.data().assetCount - 1) })
  })
  return { removed: true }
}
