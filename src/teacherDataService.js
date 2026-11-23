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
import { firebaseApp } from './firebaseConfig.js'
import { STUDENT_ACTIVITY_COLLECTION } from './submissionService.js'

const MAX_DRAWING_BYTES = 15 * 1024 * 1024

function getServices() {
  if (!firebaseApp) throw new Error('Firebase가 올바르게 설정되지 않았어요.')
  return {
    db: getFirestore(firebaseApp),
    storage: getStorage(firebaseApp),
  }
}

export async function fetchStudentActivities() {
  const { db } = getServices()
  const snapshot = await getDocs(collection(db, STUDENT_ACTIVITY_COLLECTION))
  return snapshot.docs.map((activityDocument) => ({
    id: activityDocument.id,
    ...activityDocument.data(),
  }))
}

export async function fetchDrawingBlob(storagePath) {
  if (!storagePath) throw new Error('저장된 그림 경로가 없어요.')
  const { storage } = getServices()
  return getBlob(ref(storage, storagePath), MAX_DRAWING_BYTES)
}

export async function deleteStudentActivity(activityId, storagePath) {
  const { db, storage } = getServices()
  await deleteDoc(doc(db, STUDENT_ACTIVITY_COLLECTION, activityId))

  if (!storagePath) return { storageDeleted: true }

  try {
    await deleteObject(ref(storage, storagePath))
    return { storageDeleted: true }
  } catch (error) {
    if (error?.code === 'storage/object-not-found') return { storageDeleted: true }
    return { storageDeleted: false, storageError: error }
  }
}
