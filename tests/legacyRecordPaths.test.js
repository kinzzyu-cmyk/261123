import test from 'node:test'
import assert from 'node:assert/strict'
import { checkedDrawingPath } from '../src/legacyRecordPaths.js'

const stored = {
  id: 'record-id',
  user: { uid: 'student-id' },
  drawing: { storagePath: 'student-drawings/student-id/record-id.png' },
}

test('기존 제출 형태의 그림 경로와 그림 미첨부 기록을 처리한다', () => {
  assert.equal(checkedDrawingPath(stored), stored.drawing.storagePath)
  assert.equal(checkedDrawingPath({ ...stored, drawing: undefined }), null)
})

test('그림이 해당 Firebase 문서와 학생의 저장 경로에 속해야 한다', () => {
  for (const storagePath of ['todaysFitWorks/student-id/record-id.png', 'student-drawings/other-id/record-id.png', 'student-drawings/student-id/another-record.png']) {
    assert.throws(() => checkedDrawingPath({ ...stored, drawing: { storagePath } }), { code: 'storage/invalid-activity-path' })
  }
})
