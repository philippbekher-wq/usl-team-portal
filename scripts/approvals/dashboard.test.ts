import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterTeamSubmissions, submissionPath, submissionStatusLabel, teamSubmissionTotals, templateExpired, type TeamSubmissionItem } from '../../supabase/functions/_shared/approvals/dashboard-model.ts'

const item: TeamSubmissionItem = { id: 'one', kind: 'submission', code: 'CLUB-2026-001', status: 'received', seasonYear: 2026, receivedAt: '2026-11-01T12:00:00Z', replyBy: '2026-11-06T12:00:00Z', mediaType: 'graphic', materialType: 'Social graphic', track: 'pre_approval', version: 1, isTemplate: false, templateCode: null, priorSubmission: null }
test('all published decision states have distinct team-facing labels', () => {
  assert.equal(submissionStatusLabel('deemed_approved'), 'Deemed approved')
  assert.equal(submissionStatusLabel('rejected'), 'Disapproved')
  assert.equal(submissionStatusLabel('changes_requested'), 'Changes requested')
  assert.equal(submissionStatusLabel('reviewed'), 'Reviewed')
  assert.equal(submissionStatusLabel('future_status'), 'Unknown status')
})
test('search, status and year filters combine without dropping historical submissions by default', () => {
  const items = [item, { ...item, id: 'two', code: 'CLUB-2025-002', seasonYear: 2025, status: 'approved' }, { ...item, id: 'batch', kind: 'year_end' as const, code: 'Year-end 2026', materialType: 'Year-end batch', mediaType: null, status: 'reviewed' }]
  assert.equal(filterTeamSubmissions(items, '').length, 3)
  assert.deepEqual(filterTeamSubmissions(items, ' club-2025 ', 'approved', '2025').map(row => row.id), ['two'])
  assert.deepEqual(filterTeamSubmissions(items, 'year-end').map(row => row.id), ['batch'])
  assert.deepEqual(filterTeamSubmissions(items, 'social', 'received', '2025'), [])
})
test('totals distinguish deemed approval from year-end review and never infer approval from a past deadline', () => {
  const totals = teamSubmissionTotals([item, { ...item, status: 'approved' }, { ...item, status: 'deemed_approved' }, { ...item, status: 'changes_requested' }, { ...item, status: 'rejected' }, { ...item, status: 'in_review' }, { ...item, status: 'reviewed' }])
  assert.deepEqual(totals, { total: 7, received: 2, approved: 2, changes: 1 })
})
test('template expiry follows the existing New York calendar year and approved states only', () => {
  const template = { ...item, isTemplate: true, templateCode: 'CLUB-T-2026-001', status: 'approved' }
  assert.equal(templateExpired(template, new Date('2027-01-01T00:30:00Z')), false)
  assert.equal(templateExpired(template, new Date('2027-01-01T05:00:00Z')), true)
  assert.equal(templateExpired({ ...template, isTemplate: false }, new Date('2027-02-01')), false)
  assert.equal(templateExpired({ ...template, status: 'rejected' }, new Date('2027-02-01')), false)
})
test('single submissions and year-end batches link to their own detail routes', () => {
  assert.equal(submissionPath(item), '/approvals/submissions/one')
  assert.equal(submissionPath({ ...item, kind: 'year_end' }), '/approvals/batches/one')
})
