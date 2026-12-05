import { isControlledExperiment, readLabSnapshot } from '../fitLab.js'
import { briefFields, conditionLabels, escape, imageSlot, labFields, peerFields, routes, slots, studioFields } from '../fitViews.js'
import { firstDesignFields, recommendationBase } from '../portfolio.js'
import { formatKst } from './csvExport.js'

const statuses = { changed: '변경', added: '추가', removed: '삭제', unchanged: '유지' }
const predictionFields = { prediction: '예상 변화', predictionReason: '예측 이유' }
const colors = { mainColor: '주조색', accentColor: '강조색' }
const conditions = { ...conditionLabels, walkMinutes: '걷는 시간(분)' }
const reviewFields = {
  decision: '추천에 대한 판단', decisionReason: '판단 이유', consideredCondition: '고려한 조건',
  modifiedDetail: '수정한 디테일', expectedEffect: '기대 효과', needsTest: '실제 착용으로 확인할 사항',
  ...peerFields, pitch: '발표 핵심 문장', finalReflection: '최종 성찰',
}
const workFields = { title: '작품명', type: '품목', color: '색상', silhouette: '실루엣', feature: '디테일', tpo: '활용 상황' }
const stages = routes.slice(1, 8)
const hasValue = value => value != null && (typeof value !== 'string' || Boolean(value.trim()))
const comparable = value => typeof value === 'string' ? value.replaceAll('\r\n', '\n') : value
const image = value => value ? { image: value } : undefined
const pair = (a, b) => hasValue(a) || hasValue(b) ? { pair: [a ?? null, b ?? null] } : undefined
const fields = (source, labels) => Object.entries(labels).map(([key, label]) => [key, label, source?.[key]])

export function submissionLabel(record) {
  const version = Number(record.version)
  const type = version === 1 ? '최초 제출' : record.status === 'resubmitted' || version > 1 ? '재제출' : '제출'
  return `Version ${record.version} · ${type}`
}

export function feedbackForVersions(feedback, before, after) {
  const first = Math.min(Number(before.version), Number(after.version))
  const last = Math.max(Number(before.version), Number(after.version))
  return feedback.filter(item => {
    const version = Number(item.submissionVersion)
    const resubmitted = item.resubmittedVersion
    return !Number.isInteger(version) || version <= 0 || (version >= first && version <= last) ||
      (Number.isInteger(resubmitted) && resubmitted >= first && resubmitted <= last)
  })
}

function snapshotGroups(project = {}) {
  const { firstFit, savedPrediction, studio = {}, lab, completedSteps } = project
  const works = studio.works ?? []
  const worksById = new Map(works.map(work => [work.id, work]))
  const selected = project.recommendationGenerated && project.studio ? recommendationBase(project) : null
  const selectedName = selected ? `${selected.number} · ${selected.name}` : ''
  const designItems = Object.fromEntries(Object.keys(slots).map(slot =>
    [slot, worksById.get(studio.replacements?.[slot])?.title ?? selected?.items?.[slot]]))
  const group = (key, rows, title = '') => ({ key, title, rows })
  const experiments = (lab?.history ?? []).map((record, index) => {
    const { a, b, comparison, notes, prediction, reconstructed } = readLabSnapshot(record)
    const time = formatKst(record.timestamp)
    return group(`experiment:${record.id || record.timestamp || index}`, [
      ['look', '실험 기준 코디', comparison.a?.number],
      ['control', '통제 조건', isControlledExperiment(comparison) ? '통제 실험 · 걷는 시간만 변경' : '탐색 기록'],
      ...Object.entries(conditions).map(([key, label]) => [`condition:${key}`, label, pair(a?.[key], b?.[key])]),
      ...[...comparison.rows, ...comparison.styleRows].map(row => [`result:${row.label}`, row.label, pair(row.a, row.b)]),
      ['system-reason', reconstructed ? '추천 근거 · 현재 규칙으로 복원' : '추천 근거', pair(comparison.a?.reason, comparison.b?.reason)],
      ...fields(prediction, predictionFields), ...fields(notes, labFields),
    ], time ? `실험 · ${time}` : `실험 ${index + 1}`)
  })
  return {
    brief: [group('brief', fields(project.brief, briefFields))],
    'first-fit': [group('first-fit', [...fields(firstFit, { ...firstDesignFields, ...colors }),
      ...fields(savedPrediction ?? firstFit, predictionFields), ['image', '첫 코디 도식', image(firstFit?.imageId)]])],
    recommendation: [group('recommendation', [
      ...fields(project.recommendedConditions ?? project.conditions, conditions),
      ['look', '선택한 기준 코디', selectedName], ...fields(selected?.items, slots),
      ['silhouette', '추천 실루엣', selected?.silhouette],
      ...fields({ mainColor: selected?.colors[0], accentColor: selected?.colors[1] }, colors), ['reason', '추천 근거', selected?.reason],
    ])],
    lab: experiments,
    studio: [group('studio', fields(studio, { ...studioFields, ...colors })),
      ...works.map((work, index) => group(`work:${work.id || index}`, [
        ...fields(work, workFields), ['image', '작품 이미지', image(work.imageId)],
      ], work.title || `자작 의상 ${index + 1}`))],
    review: [group('review', fields(project.review, reviewFields))],
    board: [group('board', [
      ...fields(designItems, Object.fromEntries(Object.entries(slots).map(([key, label]) => [key, `최종 ${label}`]))),
      ['image', '최종 스타일 제안 도식', image(studio.imageId)],
      ['complete', '보드 저장', Array.isArray(completedSteps) ? (completedSteps.includes('board') ? '완료' : '미완료') : undefined],
    ])],
  }
}

function compareRows(before, after) {
  const rows = new Map()
  for (const [index, source] of [before, after].entries()) {
    for (const [key, label, value] of source) {
      if (!rows.has(key)) rows.set(key, { label, values: [null, null] })
      if (hasValue(value)) rows.get(key).values[index] = value
    }
  }
  return [...rows.values()].filter(({ values }) => values.some(hasValue)).map(row => {
    const [before, after] = row.values
    const status = before == null ? 'added' : after == null ? 'removed'
      : JSON.stringify(comparable(before)) === JSON.stringify(comparable(after)) ? 'unchanged' : 'changed'
    return { ...row, status }
  })
}

export function compareSubmissions(before, after) {
  const snapshots = [snapshotGroups(before?.draft ?? {}), snapshotGroups(after?.draft ?? {})]
  const counts = { changed: 0, added: 0, removed: 0, unchanged: 0 }
  const groups = stages.flatMap(([stage, , label]) => {
    const matches = new Map()
    for (const [index, snapshot] of snapshots.entries()) {
      const occurrences = new Map()
      for (const group of snapshot[stage]) {
        const occurrence = (occurrences.get(group.key) ?? 0) + 1
        occurrences.set(group.key, occurrence)
        const key = `${group.key}:${occurrence}`
        if (!matches.has(key)) matches.set(key, [null, null])
        matches.get(key)[index] = group
      }
    }
    const stageGroups = [...matches.values()].map(([left, right]) => {
      const rows = compareRows(left?.rows ?? [], right?.rows ?? [])
      for (const row of rows) counts[row.status]++
      return { stage, label, title: right?.title || left?.title, rows }
    }).filter(group => group.rows.length)
    return stageGroups.length ? stageGroups : [{ stage, label, rows: [] }]
  })
  return { groups, counts }
}

const noRecord = '<span class="muted">기록 없음</span>'
function renderValue(value, label) {
  if (value == null) return noRecord
  if (value.image) return imageSlot(value.image, label)
  if (value.pair) return `<dl class="version-pair">${value.pair.map((part, index) =>
    `<div><dt>${index === 0 ? 'A' : 'B'}</dt><dd>${hasValue(part) ? escape(part) : noRecord}</dd></div>`).join('')}</dl>`
  return escape(value)
}

export function versionComparison(before, after, feedback = '') {
  const { groups, counts } = compareSubmissions(before, after)
  const differences = counts.changed + counts.added + counts.removed
  return `<section class="version-comparison" aria-labelledby="version-comparison-title">
    <header class="version-comparison-header">
      <div><h3 id="version-comparison-title">제출 버전 비교</h3>
        <p class="version-counts"><strong data-version-count="differences">변경 항목 ${differences}개</strong>
          <span>변경 ${counts.changed} · 추가 ${counts.added} · 삭제 ${counts.removed}</span>
          <strong data-version-count="unchanged">유지 항목 ${counts.unchanged}개</strong></p></div>
      <div class="version-comparison-controls">
        <div role="group" aria-label="비교 범위">
          <button type="button" class="button" data-version-filter="all" aria-pressed="true">전체 비교</button>
          <button type="button" class="button" data-version-filter="changed" aria-pressed="false">변경 항목만 보기</button>
        </div>
        <button type="button" class="button" data-version-expand aria-haspopup="dialog">전체 화면 비교</button>
      </div>
    </header>
    <p data-version-empty role="status" hidden>변경·추가·삭제된 학습 항목이 없습니다.</p>
    <div class="version-table-scroll" role="region" aria-label="학습 항목별 버전 비교표" tabindex="0">
      <table class="version-table"><colgroup><col class="version-item"><col class="version-status"><col><col></colgroup>
        <thead><tr><th scope="col">학습 항목</th><th scope="col">상태</th>
          ${[before, after].map(record => `<th scope="col"><strong>${escape(submissionLabel(record))}</strong><small>${escape(formatKst(record.submittedAt))}</small></th>`).join('')}</tr></thead>
        ${groups.map(({ stage, label, title, rows }) => `<tbody data-version-stage="${stage}">
          <tr class="version-section"><th scope="rowgroup" colspan="4">${escape(label)}${title ? ` <span>· ${escape(title)}</span>` : ''}</th></tr>
          ${rows.map(({ label, values, status }) => `<tr data-version-status="${status}">
            <th scope="row">${escape(label)}</th><td><span class="version-badge">${statuses[status]}</span></td>
            ${values.map(value => `<td class="version-value">${renderValue(value, label)}</td>`).join('')}</tr>`).join('') ||
            '<tr><td colspan="4" class="muted">두 버전에 저장된 항목이 없습니다.</td></tr>'}
        </tbody>`).join('')}
      </table>
    </div>${feedback}
  </section>`
}
