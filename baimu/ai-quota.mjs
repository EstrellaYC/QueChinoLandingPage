import {createHmac} from 'node:crypto'
import {isIP} from 'node:net'
import {setTimeout as delay} from 'node:timers/promises'

const windowMs = 10 * 60 * 1000
const perAddress = 12
const maxMonthly = 5000
const maxAttempts = 5

function address(ip) {
  if (typeof ip !== 'string') return null
  const family = isIP(ip)
  if (family === 4) return ip
  if (family !== 6 || ip.includes('%')) return null
  // Keep equivalent IPv6 spellings and IPv4-mapped addresses in one bucket.
  const normalized = new URL('http://[' + ip + ']/').hostname.slice(1, -1)
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(normalized)
  if (!mapped) return normalized
  return mapped.slice(1).flatMap(part => {
    const n = parseInt(part, 16)
    return [n >> 8, n & 255]
  }).join('.')
}

function validSnapshot(data, month, window) {
  if (!data || !Number.isInteger(data.total) || data.total < 1 || data.total > maxMonthly ||
      !Number.isSafeInteger(data.window) || data.window > window ||
      new Date(data.window * windowMs).toISOString().slice(0, 7) !== month ||
      !data.hits || typeof data.hits !== 'object' || Array.isArray(data.hits)) return false
  let sum = 0
  for (const [id, n] of Object.entries(data.hits)) {
    if (!/^[a-f0-9]{64}$/.test(id) || !Number.isInteger(n) || n < 1 || n > perAddress) return false
    sum += n
    if (sum > data.total) return false
  }
  return sum > 0
}

// The caller supplies a dedicated, strongly consistent store and the IP from
// Netlify's context. Reserve once before contacting the provider. A timeout
// never authorizes an unconfirmed call, even if a write might have landed.
export async function reserveAiCall(store, options) {
  try {
    const {ip, secret, now = new Date(), monthlyLimit} = options
    const limit = typeof monthlyLimit === 'string' && /^[1-9][0-9]{0,3}$/.test(monthlyLimit)
      ? Number(monthlyLimit) : monthlyLimit
    if (!Number.isInteger(limit) || limit < 1 || limit > maxMonthly ||
        typeof secret !== 'string' || !secret.trim() ||
        !(now instanceof Date) || !Number.isFinite(now.getTime())) return false
    const client = address(ip)
    if (!client) return false
    const month = now.toISOString().slice(0, 7)
    const key = 'ai-quota-' + month
    const window = Math.floor(now.getTime() / windowMs)
    const id = createHmac('sha256', secret).update('baimu-ai-v1:' + window + ':' + client).digest('hex')
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const prior = await store.getWithMetadata(key, {type:'json'})
      if (prior !== null && (typeof prior?.etag !== 'string' || !prior.etag ||
          !validSnapshot(prior.data, month, window))) return false
      const total = prior?.data.total ?? 0
      if (total >= limit) return false
      // At most 5,000 pseudonyms in one monthly record. Discard the previous
      // ten-minute window as soon as a new one starts, keeping the monthly sum.
      const hits = prior?.data.window === window ? {...prior.data.hits} : {}
      if ((hits[id] ?? 0) >= perAddress) return false
      hits[id] = (hits[id] ?? 0) + 1
      const condition = prior ? {onlyIfMatch:prior.etag} : {onlyIfNew:true}
      const result = await store.setJSON(key, {total:total + 1, window, hits}, condition)
      if (result?.modified === true) return true
      if (result?.modified !== false) return false
      // Only a definite ETag conflict can be retried.
      if (attempt + 1 < maxAttempts) await delay(1 + Math.floor(Math.random() * 10 * (attempt + 1)))
    }
  } catch {
    // No logging of requests, IPs, or provider credentials.
  }
  return false
}
