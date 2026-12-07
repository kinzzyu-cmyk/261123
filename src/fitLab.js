import { DEFAULT_CONDITIONS, RECOMMENDATION_RULE_VERSION, compareLook, normalizeConditions } from './recommendation.js'
import { scenarioForConditions, scenarioForProject } from './scenarios.js'

export const observationKeys = ['observation', 'changedDetail', 'maintainedDetail']
export const interpretationKeys = ['interpretation', 'expectedEffect', 'needsTest']

export function defaultLabConditions(base = DEFAULT_CONDITIONS) {
  const common = normalizeConditions(base)
  return { a: { ...common, walkMinutes: 10 }, b: { ...common, walkMinutes: 60 } }
}

export function labConditions(lab) {
  const a = normalizeConditions({ ...DEFAULT_CONDITIONS, ...lab.a })
  const b = normalizeConditions({ ...a, ...lab.b })
  if (lab.unlocked) return { a, b }
  return {
    a,
    b: { ...a, walkMinutes: b.walkMinutes },
  }
}

export function isControlledExperiment(comparison) {
  return comparison.controlled && comparison.walkChanged
}

export function matchesLabScenario(project, { a, b }) {
  const scenario = scenarioForProject(project)
  return [a, b].every(conditions => scenarioForConditions(conditions) === scenario)
}

export function labDraft(project) {
  const { lab } = project
  const { a, b } = labConditions(lab)
  const { prediction, predictionReason } = project.savedPrediction ?? project.firstFit
  const collect = keys => Object.fromEntries(keys.map(key => [key, lab[key]]))
  return {
    a, b, selectedLook: lab.selectedLook, mode: lab.unlocked ? 'extended' : 'basic',
    prediction: { prediction, predictionReason },
    observation: collect(observationKeys),
    interpretation: collect(interpretationKeys),
    comparison: compareLook(a, b, lab.selectedLook),
  }
}

export function saveLabSnapshot(project, timestamp = new Date().toISOString()) {
  return { ...labDraft(project), timestamp, ruleVersion: RECOMMENDATION_RULE_VERSION }
}

export function readLabSnapshot(record) {
  return {
    ...record,
    comparison: record.comparison ?? compareLook(record.a, record.b, record.selectedLook),
    notes: record.notes ?? { ...record.observation, ...record.interpretation },
    reconstructed: !record.comparison,
  }
}

export function labEvidence(project) {
  const records = (project.lab.history ?? []).filter(record => matchesLabScenario(project, record))
  for (const [index, record] of records.entries()) {
    const evidence = readLabSnapshot(record)
    if (isControlledExperiment(evidence.comparison)) return { ...evidence, saved: true, olderControlled: index > 0 }
  }
  if (records.length) return { ...readLabSnapshot(records[0]), saved: true }
  return { ...readLabSnapshot(labDraft(project)), saved: false }
}
