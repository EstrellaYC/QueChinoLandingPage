import { createHmac } from 'node:crypto'

// Student sign-in only. The caller binds the provider, callback URL and
// one-time state to the browser before exchanging a code.
const providers = new Map([
  ['google', {
    id: 'GOOGLE_CLIENT_ID', secret: 'GOOGLE_CLIENT_SECRET',
    login: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'openid email'
  }],
  ['facebook', {
    id: 'FACEBOOK_APP_ID', secret: 'FACEBOOK_APP_SECRET',
    login: 'https://www.facebook.com/v27.0/dialog/oauth',
    token: 'https://graph.facebook.com/v27.0/oauth/access_token',
    scope: 'public_profile'
  }],
  ['wechat', {
    id: 'WECHAT_APP_ID', secret: 'WECHAT_APP_SECRET',
    login: 'https://open.weixin.qq.com/connect/qrconnect',
    token: 'https://api.weixin.qq.com/sns/oauth2/access_token',
    scope: 'snsapi_login'
  }]
])

function valid(value, max) {
  return typeof value === 'string' && value.length > 0 &&
    value.length <= max && !/[\s\u0000-\u001f\u007f]/u.test(value)
}

function configured(env, name) {
  const provider = providers.get(name)
  return !!provider && valid(env?.[provider.id], 512) && valid(env?.[provider.secret], 2048)
}

export function socialProviders(env) {
  return [...providers.keys()].filter(name => configured(env, name))
}

function check(ok) {
  if (!ok) throw new Error('Social sign-in unavailable')
}

function settings(env, name, redirectUri) {
  check(configured(env, name) && valid(redirectUri, 2048) && URL.canParse(redirectUri))
  const url = new URL(redirectUri)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  check((url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
    !url.username && !url.password && !redirectUri.includes('#'))
  const spec = providers.get(name)
  return { spec, client: env[spec.id], secret: env[spec.secret] }
}

export function authorizeURL(env, provider, redirectUri, state) {
  const { spec, client } = settings(env, provider, redirectUri)
  check(valid(state, provider === 'wechat' ? 128 : 1024))
  const url = new URL(spec.login)
  url.search = new URLSearchParams({
    [provider === 'wechat' ? 'appid' : 'client_id']: client,
    redirect_uri: redirectUri, response_type: 'code', scope: spec.scope, state
  })
  if (provider === 'wechat') url.hash = 'wechat_redirect'
  return url.href
}

async function getJSON(url, signal, { body, token } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET', body, headers,
    signal, redirect: 'error', cache: 'no-store', credentials: 'omit'
  })
  check(response.ok)
  const value = await response.json()
  // WeChat can return HTTP 200 with an error payload.
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    !value.error && (value.errcode === undefined || value.errcode === 0))
  return value
}

export async function exchangeIdentity(env, provider, redirectUri, code) {
  try {
    const { spec, client, secret } = settings(env, provider, redirectUri)
    check(valid(code, 4096))
    const signal = AbortSignal.timeout(10000)
    const wechat = provider === 'wechat'
    const params = new URLSearchParams(wechat
      ? { appid: client, secret, code, grant_type: 'authorization_code' }
      : { client_id: client, client_secret: secret, code, redirect_uri: redirectUri })
    let tokens
    if (provider === 'google') {
      params.set('grant_type', 'authorization_code')
      tokens = await getJSON(spec.token, signal, { body: params })
    } else {
      // Neither this request URL nor upstream errors may appear in logs.
      tokens = await getJSON(spec.token + '?' + params, signal)
    }
    const token = tokens.access_token
    check(valid(token, 8192))
    let subject, email
    if (wechat) {
      // The code exchange already gives us the app-scoped identifier.
      subject = tokens.openid
    } else if (provider === 'facebook') {
      const proof = createHmac('sha256', secret).update(token).digest('hex')
      const me = await getJSON('https://graph.facebook.com/v27.0/me?fields=id&appsecret_proof=' + proof, signal, { token })
      subject = me.id
    } else {
      const me = await getJSON('https://openidconnect.googleapis.com/v1/userinfo', signal, { token })
      subject = me.sub
      if ((me.email_verified === true || me.email_verified === 'true') &&
          valid(me.email, 254) && /^[^@<>]+@[^@<>]+\.[^@<>]+$/.test(me.email)) email = me.email
    }
    check(valid(subject, 512))
    const id = [provider, client, subject].map(encodeURIComponent).join(':')
    return email ? { id, email } : { id }
  } catch {
    // Never propagate provider responses, request URLs, tokens or codes.
    throw new Error('Social sign-in failed')
  }
}
