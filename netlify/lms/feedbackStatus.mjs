import { revisionFeedback } from '../../src/lms/feedbackStatus.js'

const time = value => value?.toMillis?.() ?? (value == null ? NaN : new Date(value).getTime())

export const matchesPublishedVersion = (version, assessment) => Number.isInteger(version) && version > 0 &&
  assessment?.published === true && assessment.submissionVersion === version

export async function submissionHeaders(ref) {
  const snapshot = await ref.collection('submissions').orderBy('version', 'asc').select('version', 'status', 'submittedAt').get()
  return snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }))
}

export const needsResubmissionHistory = (project, items) => project.submissionVersion >= 2 &&
  items.some(item => revisionFeedback(item) && Number.isInteger(item.submissionVersion) && item.submissionVersion >= 0 &&
    item.submissionVersion < project.submissionVersion)

export function feedbackResolution(item, project, submissions, assessment) {
  const resolution = { evaluatedVersion: matchesPublishedVersion(project.submissionVersion, assessment) ? assessment.submissionVersion : null }
  if (!revisionFeedback(item)) return resolution
  const version = item.submissionVersion
  if (!Number.isInteger(version) || version < 0) return { ...resolution, resubmissionUnverified: true }
  const minimum = Math.max(2, version + 1)
  if (project.submissionVersion < minimum) return { ...resolution, resubmissionUnverified: false }

  // A feedback edit can issue a new request while keeping its original submission version.
  const requestedAt = time(item.updatedAt ?? item.createdAt)
  const newer = submissions.filter(submission => Number.isInteger(submission.version) &&
    submission.version >= minimum && submission.version <= project.submissionVersion)
  const matches = newer.filter(submission => time(submission.submittedAt) > requestedAt)
  if (matches.length) return { ...resolution, resubmittedVersion: Math.min(...matches.map(submission => submission.version)) }
  return { ...resolution, resubmissionUnverified: !Number.isFinite(requestedAt) ||
    !newer.some(submission => submission.version === project.submissionVersion) ||
    newer.some(submission => {
      const submittedAt = time(submission.submittedAt)
      return !Number.isFinite(submittedAt) || submittedAt === requestedAt
    }) }
}
