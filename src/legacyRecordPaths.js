export const STUDENT_ACTIVITY_COLLECTION = 'studentActivities'
export const STUDENT_DRAWING_FOLDER = 'student-drawings'

function validSegment(value) {
  return typeof value === 'string' && Boolean(value.trim()) && !value.includes('/') && !value.includes('\\') && value !== '.' && value !== '..'
}

export function checkedDrawingPath(activity) {
  const path = activity.drawing?.storagePath
  if (path == null || path === '') return null
  const uid = activity.user?.uid
  if (!validSegment(activity.id) || !validSegment(uid) || path !== `${STUDENT_DRAWING_FOLDER}/${uid}/${activity.id}.png`) {
    throw Object.assign(new Error('기록과 그림의 저장 경로가 일치하지 않습니다.'), { code: 'storage/invalid-activity-path' })
  }
  return path
}
