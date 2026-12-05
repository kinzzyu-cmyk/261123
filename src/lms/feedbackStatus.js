export const revisionFeedback = item => item.revisionRequested === true || item.resubmitRequired === true

export function feedbackStatus(item) {
  const resubmittedVersion = item.resubmittedVersion
  const resubmission = !revisionFeedback(item) ? '재제출 요청 없음'
    : Number.isInteger(resubmittedVersion) ? '재제출 완료'
      : item.resubmissionUnverified !== false ? '재제출 확인 불가'
        : item.resubmitRequired ? '재제출 필요' : '재제출 미확인'
  return {
    read: item.readAt ? '읽음' : '미확인',
    response: item.response ? '반영 기록 있음' : '반영 기록 미작성',
    resubmission,
    resubmittedVersion: resubmittedVersion ?? '',
    assessment: Number.isInteger(item.evaluatedVersion) ? '평가 완료' : '미평가',
  }
}
