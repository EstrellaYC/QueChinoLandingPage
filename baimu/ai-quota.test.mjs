import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reserveAiCall} from './ai-quota.mjs'

const now = new Date('2026-12-31T23:49:59.999Z')
const options = {ip:'192.0.2.100', secret:'simulated-key-for-tests', monthlyLimit:30, now}
const reserve = (store, override = {}) => reserveAiCall(store, {...options, ...override})
function fake() {
  const entries = new Map()
  let version = 0
  return {
    entries, writes:0, conflicts:0,
    async getWithMetadata(key, opts) {
      assert.deepEqual(opts, {type:'json'})
      return structuredClone(entries.get(key) ?? null)
    },
    async setJSON(key, data, condition) {
      this.writes++
      const prior = entries.get(key)
      const ok = prior ? condition.onlyIfMatch === prior.etag : condition.onlyIfNew === true
      if (ok) entries.set(key, {data:structuredClone(data), etag:String(++version)})
      else this.conflicts++
      return {modified:ok}
    }
  }
}

test('AI quota · monthly UTC limit spans IPs and windows, with rollover', async () => {
  const store = fake()
  assert.equal(await reserve(store, {monthlyLimit:'2'}), true)
  const later = new Date('2026-12-31T23:59:59.999Z')
  assert.equal(await reserve(store, {monthlyLimit:2, ip:'2001:db8::1', now:later}), true)
  assert.equal(await reserve(store, {monthlyLimit:2, now:later}), false)
  assert.equal(await reserve(store, {monthlyLimit:2, now:new Date('2027-01-01T00:00:00.000Z')}), true)
  assert.deepEqual([...store.entries.values()].map(v=>v.data.total), [2,1])
})

test('AI quota · rotates IP tags, uses one record and rejects stale workers', async () => {
  const store = fake()
  for (let i=0; i<12; i++) assert.equal(await reserve(store), true)
  assert.equal(await reserve(store), false)
  assert.equal(await reserve(store, {ip:'::ffff:192.0.2.100'}), false)
  assert.equal(await reserve(store, {ip:'2001:db8::1'}), true)
  assert.equal(await reserve(store, {ip:'2001:0db8:0:0:0:0:0:1'}), true)
  const before = [...store.entries.values()][0].data
  assert.deepEqual(Object.values(before.hits).sort((a,b)=>a-b), [2,12])
  const nextWindow = new Date('2026-12-31T23:50:00.000Z')
  assert.equal(await reserve(store, {now:nextWindow}), true)
  assert.equal(await reserve(store), false)
  assert.equal(store.entries.size, 1)
  const after = [...store.entries.values()][0].data
  assert.equal(after.total, 15)
  assert.deepEqual(Object.values(after.hits), [1])
  assert.equal(Object.hasOwn(before.hits, Object.keys(after.hits)[0]), false)
  for (const raw of [options.ip, options.secret, '2001:db8::1']) {
    assert.equal(JSON.stringify([before, after, ...store.entries.keys()]).includes(raw), false)
  }
})

test('AI quota · races for the first and last slot cannot overspend', async () => {
  const store = fake()
  const race = () => Promise.all(Array.from({length:6}, (_, i) =>
    reserve(store, {ip:'192.0.2.'+(i+1), monthlyLimit:3})))
  assert.equal((await race()).filter(Boolean).length, 3)
  assert.ok(store.conflicts > 0)
  assert.equal((await race()).some(Boolean), false)
  assert.equal([...store.entries.values()][0].data.total, 3)
  const single = fake()
  for(let i=0;i<11;i++) await reserve(single)
  assert.equal((await Promise.all([reserve(single),reserve(single)])).filter(Boolean).length, 1)
})

test('AI quota · malformed configuration or records cannot reset an allowance', async () => {
  const store = fake()
  for (const monthlyLimit of [undefined, null, '', 0, -1, 5001, 10.5, ' 2 ', '12x', true, Infinity]) {
    assert.equal(await reserve(store, {monthlyLimit}), false)
  }
  for (const bad of [{secret:''},{secret:null},{ip:'unknown'},{ip:''},{now:new Date(NaN)}]) {
    assert.equal(await reserve(store, bad), false)
  }
  assert.equal(store.writes, 0)
  assert.equal(await reserve(store,{monthlyLimit:'5000'}), true)
  const before = [...store.entries.values()][0]
  for (const prior of [undefined, {}, {data:before.data}, {...before,data:null},
    {...before, data:{...before.data,total:-1}}, {...before,data:{...before.data,hits:{}}}]) {
    store.getWithMetadata = async()=>prior
    assert.equal(await reserve(store), false)
  }
  assert.equal(store.writes, 1)
})

test('AI quota · failed reads and ambiguous writes fail closed, conflicts bounded', async () => {
  const down = fake()
  down.getWithMetadata = async()=>{throw Error('offline')}
  assert.equal(await reserve(down), false)
  assert.equal(down.writes, 0)
  for(const mode of ['timeout','unknown','conflict']){
    const store = fake()
    store.setJSON = async()=>{
      store.writes++
      if(mode==='timeout') throw Error('timeout')
      return mode==='conflict'?{modified:false}:{}
    }
    assert.equal(await reserve(store), false)
    assert.equal(store.writes, mode==='conflict'?5:1)
  }
})
