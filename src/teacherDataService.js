import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
} from 'firebase/firestore'
import {
  deleteObject,
  getBlob,
  getStorage,
  ref,
} from 'firebase/storage'
import { auth, firebaseApp } from './firebaseConfig.js'
import { isAdminUser } from './adminAccess.js'
import { STUDENT_ACTIVITY_COLLECTION, checkedDrawingPath } from './legacyRecordPaths.js'

const MAX_DRAWING_BYTES = 15 * 1024 * 1024

function getServices() {
  if (!firebaseApp) throw new Error('Firebase가 올바르게 설정되지 않았어요.')
  if (!isAdminUser(auth?.currentUser)) {
    throw Object.assign(new Error('기존 기록은 등록된 관리자만 확인할 수 있습니다.'), { code: 'permission-denied' })
  }
  return {
    db: getFirestore(firebaseApp),
    storage: getStorage(firebaseApp),
  }
}

export async function fetchStudentActivities() {
  const { db } = getServices()
  const snapshot = await getDocs(collection(db, STUDENT_ACTIVITY_COLLECTION))
  return snapshot.docs.map((activityDocument) => ({
    ...activityDocument.data(),
    id: activityDocument.id,
  }))
}

export async function fetchDrawingBlob(activity) {
  const { storage } = getServices()
  const storagePath = checkedDrawingPath(activity)
  if (!storagePath) throw new Error('저장된 그림 경로가 없어요.')
  return getBlob(ref(storage, storagePath), MAX_DRAWING_BYTES)
}

export async function deleteStudentActivity(activity) {
  const { db, storage } = getServices()
  const storagePath = checkedDrawingPath(activity)
  await deleteDoc(doc(db, STUDENT_ACTIVITY_COLLECTION, activity.id))

  if (!storagePath) return { storageDeleted: true }

  try {
    await deleteObject(ref(storage, storagePath))
    return { storageDeleted: true }
  } catch (error) {
    if (error?.code === 'storage/object-not-found') return { storageDeleted: true }
    return { storageDeleted: false, storageError: error }
  }
}
