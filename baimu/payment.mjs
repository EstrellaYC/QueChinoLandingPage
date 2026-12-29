// A verified event is evidence of Stripe's message, not of the recipient's identity.
// Before crediting, match reference, amount, currency, linkId (or bound sessionId)
// and atomically deduplicate both the order and the Checkout Session in storage.
function paymentFailure(status = 400) {
  throw Object.assign(new Error('Stripe webhook rejected'), { status, code: 'webhook' })
}

async function signedStripePayload(request, secret) {
  const header = request.headers.get('stripe-signature') || ''
  if (header.length > 4096) paymentFailure()
  const values = header.split(',').map(v => v.trim())
  const stamps = values.filter(v => v.startsWith('t='))
  const candidates = values.filter(v => /^v1=[a-f0-9]{64}$/i.test(v))
  if (stamps.length !== 1 || !/^t=[1-9]\d{0,11}$/.test(stamps[0]) || !candidates.length)
    paymentFailure()
  const timestamp = stamps[0].slice(2)
  if (Math.abs(Math.floor(Date.now()/1000) - Number(timestamp)) > 300) paymentFailure()

  const limit = 1048576
  if (Number(request.headers.get('content-length')) > limit) paymentFailure(413)
  if (!request.body || request.bodyUsed) paymentFailure()
  const reader = request.body.getReader()
  const bytes = new TextEncoder()
  const prefix = bytes.encode(timestamp + '.')
  const chunks = []
  let length = 0
  try {
    while (true) {
      const {done, value} = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) {
        await reader.cancel().catch(() => {})
        paymentFailure(413)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const signed = new Uint8Array(prefix.length + length)
  signed.set(prefix)
  let offset = prefix.length
  for (const chunk of chunks) {
    signed.set(chunk, offset)
    offset += chunk.byteLength
  }

  const key = await crypto.subtle.importKey('raw', bytes.encode(secret),
    {name:'HMAC', hash:'SHA-256'}, false, ['verify'])
  for (const candidate of candidates) {
    const signature = Uint8Array.from(candidate.slice(3).match(/../g), x => parseInt(x,16))
    if (await crypto.subtle.verify('HMAC', key, signature, signed)) {
      try {
        return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(signed.subarray(prefix.length)))
      } catch {
        paymentFailure()
      }
    }
  }
  paymentFailure()
}

export async function verifyPayment(request, env) {
  const secret = env?.STRIPE_WEBHOOK_SECRET
  if (!['live','test'].includes(env?.PAYMENT_MODE) || typeof secret !== 'string' ||
      !/^whsec_\S+$/.test(secret)) paymentFailure(503)
  if (request.method !== 'POST') paymentFailure(405)
  const event = await signedStripePayload(request, secret)
  const live = env.PAYMENT_MODE === 'live'
  if (!event || typeof event.type !== 'string' || event.livemode !== live ||
      typeof event.id !== 'string' || !/^evt_[a-zA-Z0-9_]+$/.test(event.id) ||
      (event.object !== undefined && event.object !== 'event')) paymentFailure()
  const type = event.type
  if (type==='charge.refunded'||type==='charge.dispute.created') {
    const c=event.data?.object, refund=type==='charge.refunded'
    const pi=typeof c?.payment_intent==='string'?c.payment_intent:c?.payment_intent?.id
    const amount=refund?c?.amount_refunded:c?.amount
    if(c?.object!==(refund?'charge':'dispute')||c.livemode!==live||!/^pi_[a-zA-Z0-9_]+$/.test(pi||'')||
      !Number.isSafeInteger(amount)||amount<=0||!/^[a-z]{3}$/.test(c.currency||''))return null
    return {eventId:event.id,paymentIntent:pi,amount,currency:c.currency,adjustment:refund?'refunded':'dispute'}
  }
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded',
        'checkout.session.async_payment_failed', 'checkout.session.expired'].includes(type)) return null
  const s = event.data?.object
  if (s?.object !== 'checkout.session' || s.livemode !== live ||
      typeof s.id !== 'string' || !/^cs_[a-zA-Z0-9_]+$/.test(s.id)) paymentFailure()
  if (s.mode !== 'payment') return null

  const extract = value => typeof value === 'string' ? value : value?.id
  const isReference = ref => typeof ref === 'string' && /^[0-9a-f]{48}$/.test(ref)
  let linkId = null, reference = s.client_reference_id
  if (s.payment_link === null) {
    const order = s.metadata?.orderId
    if (!isReference(order) || (reference != null && reference !== order)) return null
    reference = order
  } else {
    linkId = extract(s.payment_link)
    if (typeof linkId !== 'string' || !/^plink_[a-zA-Z0-9_]+$/.test(linkId))return null
    if (!isReference(reference)) {
      // Unattributed payments are only relevant for this shop's registered links.
      if (!env.ownedLinks?.has(linkId))return null
      reference=null
    }
  }
  if (!Number.isSafeInteger(s.amount_total) || s.amount_total <= 0 ||
      typeof s.currency !== 'string' || !/^[a-zA-Z]{3}$/.test(s.currency)) return null

  let status
  if (type === 'checkout.session.expired') {
    if (s.payment_status !== 'unpaid' || s.status !== 'expired') return null
    status = 'expired'
  } else {
    if (s.status !== 'complete') return null
    if (type === 'checkout.session.async_payment_failed' && s.payment_status === 'unpaid') status = 'failed'
    else if (type === 'checkout.session.completed' && s.payment_status === 'unpaid') status = 'processing'
    else if (type !== 'checkout.session.async_payment_failed' && s.payment_status === 'paid') status = 'paid'
    else return null
  }
  const paymentIntent = extract(s.payment_intent) ?? null
  if (paymentIntent !== null && (typeof paymentIntent !== 'string' || !/^pi_[a-zA-Z0-9_]+$/.test(paymentIntent))) return null
  if (status === 'paid' && !paymentIntent) return null
  const email = s.customer_details?.email || s.customer_email
  const buyerEmail = typeof email === 'string' && email.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)
    ? email.toLowerCase() : null
  return {
    eventId:event.id, sessionId:s.id, linkId, reference, amount:s.amount_total,
    ...(Number.isSafeInteger(s.amount_subtotal)?{subtotal:s.amount_subtotal,tax:s.total_details?.amount_tax??0,
      discount:s.total_details?.amount_discount??0,shipping:s.total_details?.amount_shipping??0}:{}),
    ...(s.automatic_tax?.enabled?{autoTax:s.automatic_tax.status}:{}),
    ...(Number.isSafeInteger(event.created)?{eventAt:event.created*1000}:{}),
    currency:s.currency.toLowerCase(), paid:status === 'paid', paymentIntent, status, buyerEmail
  }
}
