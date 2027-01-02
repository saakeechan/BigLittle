import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = ['members.js', 'matching.js'].map(path =>
  readFileSync(new URL('../' + path, import.meta.url), 'utf8')).join('\n')
const { rank } = Function(source + '\nreturn matchmaking')()
const seek = 'Seeking mentorship', offer = 'Offering mentorship'
const collab = 'Collaborate', network = 'Network'

function scores(roles, ...peers) {
  const viewer = { id: 0, roles }
  const matches = rank(viewer, [viewer, ...peers.map((roles, i) => ({ id: i + 1, roles }))])
  assert.equal(matches.has(0), false)
  return peers.map((_, i) => matches.get(i + 1).score)
}

test('matching accounts for priority on both sides and rewards multiple purposes', () => {
  const [all, reversed, first, second, third, fourth] = scores(
    [collab, network, seek, offer],
    [collab, network, offer, seek], [network, collab, offer, seek],
    [collab], [network], [offer], [seek])
  assert.ok(all > reversed && reversed > first && first > second && second > third && third > fourth)
  const [a, b, c] = scores([network, collab], [network], [collab], [seek, network])
  assert.ok(a > c && c > b)
})

test('mentorship is reciprocal while network and collaboration match themselves', () => {
  for (const [role, desired] of [[seek, offer], [offer, seek], [network, network], [collab, collab]]) {
    const purposes = [seek, offer, network, collab]
    const results = scores([role], ...purposes.map(p => [p]))
    results.forEach((score, i) => assert.equal(score > 0, purposes[i] === desired))
  }
})

test('legacy goal order takes precedence, keeps additional roles and deduplicates collaboration', () => {
  const viewer = { id: 1, goal: 'Find a mentor|Join or start a project|Collaborate on research', roles: [collab, seek, network] }
  const peer = { id: 2, goal: 'Be a mentor', roles: [network, collab] }
  const [match] = rank(viewer, [peer]).values()
  assert.deepEqual(match.reasons, [offer, collab, network])
  assert.equal(match.score, scores([seek, collab, network], [offer, network, collab])[0])
})

test('mentor skills match mentee interests in either direction and retired text is ignored', () => {
  for (const role of [seek, offer]) {
    const viewer = { id: 1, roles: [role], interests: 'Robotics', skills: 'Robotics', need: 'Drawing' }
    const roles = [role === seek ? offer : seek]
    const peers = [{ id: 2, roles, interests: 'Robotics', skills: 'Robotics' },
      { id: 3, roles, interests: 'Drawing', skills: 'Drawing', need: 'Robotics' }]
    const matches = rank(viewer, peers, { 3: { give: 1, receive: 1 } })
    assert.ok(matches.get(2).score > matches.get(3).score)
    assert.ok(matches.get(2).reasons.includes('Mentor skills align with mentee interests'))
    assert.deepEqual(matches, rank({ ...viewer, need: '' }, peers.map(p => ({ ...p, need: '' }))))
  }
})

test('profiles without purposes still receive academic recommendations', () => {
  const matches = rank({ id: 1, major: 'CS' }, [{ id: 2, major: 'Computer science' }, { id: 3, major: 'Film' }])
  assert.ok(matches.get(2).score > matches.get(3).score)
})
