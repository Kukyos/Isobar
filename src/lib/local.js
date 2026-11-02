// Local mode: a stand-in for the Supabase client so Isobar runs with no backend.
// Data lives in localStorage, seeded with the same demo debates as supabase/seed.sql.
// It covers only the query calls the app makes; the triggers from the SQL migration
// (tally rows, vote counting, fixed first vote, argument backs) are redone in JS here.

const KEY = 'isobar-local-db'
const SESSION = 'isobar-local-session'
const uuid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
const hours = (h) => new Date(Date.now() + h * 36e5).toISOString()

const people = [
  ['priya', 'Priya Nair', 'Policy researcher. Will cite the study.'],
  ['tom', 'Tom Okafor', 'Teacher. Argues for a living, unpaid.'],
  ['dana', 'Dana Wolfe', 'Food writer. The hot dog question is not a joke.'],
  ['marco', 'Marco Bell', 'Line cook, amateur logician.'],
  ['ines', 'Inès Haddad', 'Climate engineer.'],
  ['sam', 'Sam Reyes', 'Remote since 2019.'],
]

// slug, title, topic, kind, status, palette, for_wing, for, against, starts (hours), judges, initial for/against %, now for/against %
const demo = [
  ['social-under-16', 'Social media should be banned for under-16s', 'Tech', 'match', 'live', 'mono', null, 'priya', 'tom', -0.3, 4312, 44, 31, 56, 41],
  ['hot-dog', 'A hot dog is a sandwich', 'Food', 'match', 'upcoming', 'mono', null, 'dana', 'marco', 5, 1840, 30, 33, 30, 33],
  ['min-wage', 'The federal minimum wage should be $20 an hour', 'Politics', 'match', 'upcoming', 'party', 'left', 'sam', 'ines', 72, 2210, 39, 37, 39, 37],
  ['remote-work', 'Remote work is better for your career', 'Culture', 'match', 'upcoming', 'mono', null, 'sam', 'priya', 24, 960, 35, 40, 35, 40],
  ['nuclear', 'Nuclear power is our best answer to climate change', 'Science', 'match', 'closed', 'mono', null, 'ines', 'tom', -24, 7218, 38, 41, 61, 35],
  ['tipping', 'Tipping culture has gone too far', 'Culture', 'match', 'closed', 'mono', null, 'marco', 'dana', -72, 3120, 62, 20, 66, 31],
  ['compulsory-voting', 'Voting should be compulsory', 'Politics', 'floor', 'open', 'mono', null, null, null, null, 5602, 40, 46, 44, 50],
  ['pineapple', 'Pineapple belongs on pizza', 'Food', 'floor', 'open', 'mono', null, null, null, null, 9810, 48, 46, 49, 45],
  ['ai-art', 'AI art is real art', 'Tech', 'floor', 'open', 'mono', null, null, null, null, 6644, 36, 55, 36, 57],
  ['cats', 'Cats make better roommates than people', 'Culture', 'floor', 'open', 'mono', null, null, null, null, 2290, 55, 38, 57, 37],
  ['billionaires', 'Billionaires should not exist', 'Politics', 'floor', 'open', 'party', 'left', null, null, null, 8120, 50, 45, 52, 43],
  ['tax-cuts', 'Income tax cuts grow the economy', 'Politics', 'floor', 'open', 'party', 'right', null, null, null, 4410, 44, 50, 43, 51],
  ['oxford-comma', 'The Oxford comma is necessary', 'Culture', 'floor', 'open', 'mono', null, null, null, null, 1433, 63, 30, 64, 30],
  ['offside', 'Football should scrap the offside rule', 'Sport', 'floor', 'open', 'mono', null, null, null, null, 3077, 30, 62, 31, 63],
]

const demoArgs = [
  ['ines', 'for', 'Australia has done it since 1924. Turnout is above 90% and campaigns have to talk to everyone, not just their base.', 412],
  ['sam', 'for', 'If showing up is normal, nobody has to be persuaded that their vote matters. It just counts.', 188],
  ['tom', 'against', "A right you are forced to use isn't really a right. Not voting is also a choice.", 377],
  ['marco', 'against', "You'd be adding millions of votes from people who picked the first name on the ballot.", 141],
  ['dana', 'against', "Fix the reasons people don't vote first: work hours, queues, distance.", 59],
]

function seed() {
  const db = { profiles: [], motions: [], tallies: [], votes: [], arguments: [], argument_backs: [] }
  const id = {}
  for (const [handle, name, bio] of people) {
    id[handle] = uuid()
    db.profiles.push({ id: id[handle], handle, name, bio, avatar_url: null, created_at: now() })
  }
  demo.forEach(([slug, title, topic, kind, status, palette, for_wing, f, a, starts, j, iF, iA, nF, nA], i) => {
    const m = {
      id: uuid(), slug, title, topic, kind, status, palette, for_wing,
      created_by: id[f ?? 'priya'], for_user: f ? id[f] : null, against_user: a ? id[a] : null,
      starts_at: starts === null ? null : hours(starts),
      created_at: new Date(Date.now() - i * 6e4).toISOString(),
    }
    db.motions.push(m)
    const p = (x) => Math.floor((j * x) / 100)
    db.tallies.push({
      motion_id: m.id,
      initial_for: p(iF), initial_against: p(iA), initial_unsure: p(100 - iF - iA),
      now_for: p(nF), now_against: p(nA), now_unsure: p(100 - nF - nA),
      merit_for: Math.floor((j * nF) / 130), merit_against: Math.floor((j * nA) / 130), merit_even: Math.floor(j / 5),
      updated_at: now(),
    })
  })
  const voting = db.motions.find((m) => m.slug === 'compulsory-voting')
  for (const [who, side, body, backs] of demoArgs) {
    db.arguments.push({ id: uuid(), motion_id: voting.id, user_id: id[who], side, body, backs, created_at: now() })
  }
  return db
}

let db
try { db = JSON.parse(localStorage.getItem(KEY)) } catch { db = null }
if (!db) db = seed()
const save = () => localStorage.setItem(KEY, JSON.stringify(db))
save()

// ---------- auth ----------
let session = JSON.parse(localStorage.getItem(SESSION) || 'null')
const authListeners = new Set()

function signInAs(email) {
  const handle = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20).padEnd(3, '_')
  let p = db.profiles.find((x) => x.handle === handle)
  if (!p) {
    p = { id: uuid(), handle, name: handle, bio: '', avatar_url: null, created_at: now() }
    db.profiles.push(p)
    save()
  }
  session = { user: { id: p.id, email } }
  localStorage.setItem(SESSION, JSON.stringify(session))
  authListeners.forEach((fn) => fn('SIGNED_IN', session))
  return { data: { session, user: session.user }, error: null }
}

const auth = {
  getSession: async () => ({ data: { session } }),
  onAuthStateChange(fn) {
    authListeners.add(fn)
    return { data: { subscription: { unsubscribe: () => authListeners.delete(fn) } } }
  },
  // no email server locally, so every method signs you straight in
  signInWithPassword: async ({ email }) => signInAs(email),
  signUp: async ({ email }) => signInAs(email),
  signInWithOtp: async ({ email }) => signInAs(email),
  signInWithOAuth: async ({ provider }) => signInAs(`${provider}_user@local`),
  async signOut() {
    session = null
    localStorage.removeItem(SESSION)
    authListeners.forEach((fn) => fn('SIGNED_OUT', null))
    return { error: null }
  },
}

// ---------- realtime (tally updates only) ----------
const tallyListeners = new Set()
function tallyChanged(t) { tallyListeners.forEach((l) => l.motionId === t.motion_id && l.fn({ new: { ...t } })) }

function channel() {
  const sub = { motionId: null, fn: null }
  return {
    on(_event, opts, fn) { sub.motionId = opts.filter.split('eq.')[1]; sub.fn = fn; return this },
    subscribe() { tallyListeners.add(sub); this.sub = sub; return this },
  }
}

// ---------- the "triggers" from the SQL migration ----------
function countVote(v, d) {
  const t = db.tallies.find((x) => x.motion_id === v.motion_id)
  t.initial_for += d * (v.initial_side === 'for'); t.initial_against += d * (v.initial_side === 'against'); t.initial_unsure += d * (v.initial_side === 'unsure')
  t.now_for += d * (v.side === 'for'); t.now_against += d * (v.side === 'against'); t.now_unsure += d * (v.side === 'unsure')
  t.merit_for += d * (v.merit === 'for'); t.merit_against += d * (v.merit === 'against'); t.merit_even += d * (v.merit === 'even')
  t.updated_at = now()
  tallyChanged(t)
}

function defaults(table, row) {
  const uid = session?.user.id
  if (table === 'motions') return { id: uuid(), created_by: uid, for_user: null, against_user: null, starts_at: null, created_at: now(), ...row }
  if (table === 'votes') return { user_id: uid, merit: null, updated_at: now(), ...row }
  if (table === 'arguments') return { id: uuid(), user_id: uid, backs: 0, created_at: now(), ...row }
  if (table === 'argument_backs') return { user_id: uid, ...row }
  return row
}

function afterInsert(table, row) {
  if (table === 'motions') db.tallies.push({ motion_id: row.id, initial_for: 0, initial_against: 0, initial_unsure: 0, now_for: 0, now_against: 0, now_unsure: 0, merit_for: 0, merit_against: 0, merit_even: 0, updated_at: now() })
  if (table === 'votes') countVote(row, 1)
  if (table === 'argument_backs') db.arguments.find((a) => a.id === row.argument_id).backs++
}

// ---------- embedded relations used by the app's select strings ----------
const profile = (id, cols) => {
  const p = db.profiles.find((x) => x.id === id)
  return p ? Object.fromEntries(cols.map((c) => [c, p[c]])) : null
}

function embed(table, row, sel) {
  const out = { ...row }
  if (table === 'motions' && sel.includes('tallies(')) out.tallies = db.tallies.filter((t) => t.motion_id === row.id).map((t) => ({ ...t }))
  if (table === 'motions' && sel.includes('for_profile:')) out.for_profile = profile(row.for_user, ['handle', 'name'])
  if (table === 'motions' && sel.includes('against_profile:')) out.against_profile = profile(row.against_user, ['handle', 'name'])
  if (table === 'arguments' && sel.includes('author:')) out.author = profile(row.user_id, ['handle', 'name'])
  return out
}

// ---------- query builder: from(table).select/insert/update/delete + filters ----------
class Query {
  constructor(table) { Object.assign(this, { table, action: 'select', sel: '*', filters: [], one: null, head: false }) }

  select(sel = '*', opts = {}) { this.sel = sel; this.returning = true; this.head = !!opts.head; return this }
  insert(row) { this.action = 'insert'; this.row = row; return this }
  update(patch) { this.action = 'update'; this.patch = patch; return this }
  delete() { this.action = 'delete'; return this }

  eq(col, val) { this.filters.push((r) => r[col] === val); return this }
  neq(col, val) { this.filters.push((r) => r[col] !== val); return this }
  in(col, vals) { this.filters.push((r) => vals.includes(r[col])); return this }
  or(spec) { // "a.eq.1,b.eq.2"
    const parts = spec.split(',').map((s) => s.split('.eq.'))
    this.filters.push((r) => parts.some(([col, val]) => r[col] === val))
    return this
  }
  order(col, { ascending = true } = {}) { this.sort = { col, ascending }; return this }
  limit(n) { this.max = n; return this }
  single() { this.one = 'single'; return this }
  maybeSingle() { this.one = 'maybe'; return this }

  run() {
    const rows = db[this.table]
    const match = (r) => this.filters.every((f) => f(r))
    let result

    if (this.action === 'insert') {
      if (!session) return { data: null, error: { message: 'Sign in first.' } }
      const row = defaults(this.table, this.row)
      if (this.table === 'votes') row.side = row.side ?? row.initial_side
      rows.push(row)
      afterInsert(this.table, row)
      result = [row]
    } else if (this.action === 'update') {
      result = rows.filter(match)
      for (const r of result) {
        if (this.table === 'votes') countVote(r, -1)
        Object.assign(r, this.patch, this.table === 'votes' ? { initial_side: r.initial_side, updated_at: now() } : {})
        if (this.table === 'votes') countVote(r, 1)
      }
    } else if (this.action === 'delete') {
      result = rows.filter(match)
      db[this.table] = rows.filter((r) => !match(r))
      if (this.table === 'argument_backs') result.forEach((b) => db.arguments.find((a) => a.id === b.argument_id).backs--)
    } else {
      result = rows.filter(match)
    }
    if (this.action !== 'select') save()

    if (this.sort) {
      const { col, ascending } = this.sort
      result = [...result].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (ascending ? 1 : -1))
    }
    if (this.max) result = result.slice(0, this.max)
    if (this.head) return { data: null, count: result.length, error: null }
    if (this.action !== 'select' && !this.returning) return { data: null, error: null }

    const data = result.map((r) => embed(this.table, r, this.sel))
    if (this.one === 'single') return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { message: 'Row not found.' } }
    if (this.one === 'maybe') return { data: data[0] ?? null, error: null }
    return { data, count: data.length, error: null }
  }

  then(ok, fail) { return Promise.resolve().then(() => this.run()).then(ok, fail) }
}

export const localClient = {
  from: (table) => new Query(table),
  auth,
  channel,
  removeChannel: (ch) => tallyListeners.delete(ch.sub),
}
