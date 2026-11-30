import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  Timestamp,
  getFirestore,
} from 'firebase/firestore'
import {
  deleteObject,
  getStorage,
  ref,
  uploadBytes,
} from 'firebase/storage'
import { firebaseApp } from './firebaseConfig.js'
import { STUDENT_ACTIVITY_COLLECTION, STUDENT_DRAWING_FOLDER } from './legacyRecordPaths.js'

export { STUDENT_ACTIVITY_COLLECTION, STUDENT_DRAWING_FOLDER }

function toTimestamp(milliseconds) {
  return Timestamp.fromMillis(Math.round(milliseconds))
}

export async function saveStudentActivity({
  user,
  conversation,
  turnCount,
  chatbotModel,
  timing,
  drawingBlob,
  canvasWidth,
  canvasHeight,
}) {
  if (!firebaseApp) throw new Error('Firebase가 올바르게 설정되지 않았어요.')
  if (!user?.uid) throw new Error('로그인 정보를 확인할 수 없어요.')
  if (!(drawingBlob instanceof Blob) || drawingBlob.type !== 'image/png') {
    throw new Error('PNG 그림 데이터를 만들지 못했어요.')
  }

  const db = getFirestore(firebaseApp)
  const storage = getStorage(firebaseApp)
  const activityRef = doc(collection(db, STUDENT_ACTIVITY_COLLECTION))
  const storagePath = `${STUDENT_DRAWING_FOLDER}/${user.uid}/${activityRef.id}.png`
  const drawingRef = ref(storage, storagePath)
  let uploaded = false

  try {
    await uploadBytes(drawingRef, drawingBlob, {
      contentType: 'image/png',
      customMetadata: {
        ownerUid: user.uid,
        activityId: activityRef.id,
      },
    })
    uploaded = true

    await setDoc(activityRef, {
      user: {
        uid: user.uid,
        name: user.displayName?.trim() || '이름 없음',
        email: user.email || '',
      },
      conversation: conversation.map(({ role, content }) => ({ role, content })),
      turnCount,
      chatbotModel,
      timing: {
        chatStartedAt: toTimestamp(timing.chatStartedAt),
        chatEndedAt: toTimestamp(timing.chatEndedAt),
        chatDurationMs: Math.round(timing.chatDurationMs),
        chatDurationSeconds: Math.round(timing.chatDurationMs / 1000),
        drawingStartedAt: toTimestamp(timing.drawingStartedAt),
        submittedAt: toTimestamp(timing.submittedAt),
        drawingDurationMs: Math.round(timing.drawingDurationMs),
        drawingDurationSeconds: Math.round(timing.drawingDurationMs / 1000),
      },
      drawing: {
        storagePath,
        format: 'png',
        contentType: 'image/png',
        byteSize: drawingBlob.size,
        width: canvasWidth,
        height: canvasHeight,
      },
      status: 'submitted',
      createdAt: serverTimestamp(),
    })
  } catch (error) {
    if (uploaded) {
      try {
        await deleteObject(drawingRef)
      } catch {
        // Firestore 저장 실패 후 업로드 파일 정리 실패는 원래 오류를 유지합니다.
      }
    }
    throw error
  }

  return {
    activityId: activityRef.id,
    storagePath,
  }
}
