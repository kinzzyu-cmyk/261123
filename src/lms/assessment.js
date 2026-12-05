export const canAssessSubmission = project => Number.isInteger(project?.submissionVersion) && project.submissionVersion > 0 &&
  ['submitted', 'resubmitted', 'completed'].includes(project.status)

export const rubricPointTotal = points => points.reduce((sum, value) => sum + (Number(value) || 0), 0)

export function rubricFromAssessment(assessment) {
  const entries = assessment?.entries
  if (!Array.isArray(entries) || entries.length !== 4 || entries.some(entry =>
    !entry || typeof entry.label !== 'string' || !Number.isInteger(entry.points) || entry.points < 1)) return null
  return entries.map(({ label, points }) => ({ label, points }))
}

export function sameRubric(first, second) {
  return Array.isArray(first) && Array.isArray(second) && first.length === second.length &&
    first.every((item, i) => item?.label === second[i]?.label && item?.points === second[i]?.points)
}
