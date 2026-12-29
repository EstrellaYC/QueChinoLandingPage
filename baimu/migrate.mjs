import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { Pool } from 'pg'

// Set BAIMU_DATABASE_URL (preferred) or NETLIFY_DATABASE_URL explicitly.
// Parse only connection identity here. Passing a connectionString to pg can
// replace the TLS configuration with query parameters from the URL.
export function poolOptions(env) {
  try {
    const url = new URL(env.BAIMU_DATABASE_URL || env.NETLIFY_DATABASE_URL)
    const host = url.hostname.replace(/^\[|\]$/g, '')
    const database = decodeURIComponent(url.pathname.slice(1))
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !host || !url.username ||
        !url.password || !database || database.includes('/') || url.hash) throw new Error()
    for (const [key, value] of url.searchParams) {
      if (key === 'sslmode' && ['require', 'verify-ca', 'verify-full'].includes(value)) continue
      if (key === 'channel_binding' && ['require', 'prefer'].includes(value)) continue
      if (key === 'ssl' && ['true', '1'].includes(value)) continue
      throw new Error()
    }
    return {
      host, database, port: Number(url.port || 5432),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      ssl: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      enableChannelBinding: true,
      max: 3,
      connectionTimeoutMillis: 8000,
      idleTimeoutMillis: 10000,
      allowExitOnIdle: true
    }
  } catch {
    // URL parsing errors can otherwise include the database password.
    throw new Error('Configura BAIMU_DATABASE_URL o NETLIFY_DATABASE_URL con una URL de PostgreSQL con TLS.')
  }
}

export function createPool(env) {
  const pool = new Pool(poolOptions(env))
  pool.on('error', () => console.error('Se cerró una conexión inactiva de PostgreSQL.'))
  return pool
}

// Never provision or migrate a database from a request, build or import.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3 || process.argv[2] !== '--apply') {
    console.error('Selecciona la base de destino y ejecuta node migrate.mjs --apply para instalar el esquema baimu.')
    process.exitCode = 1
  } else {
    let pool
    try {
      const schema = await readFile(new URL('./schema-postgres.sql', import.meta.url), 'utf8')
      pool = createPool(process.env)
      await pool.query(schema)
      console.log('Esquema baimu instalado.')
    } catch {
      console.error('Error de instalación de baimu. Comprueba la URL, el certificado TLS y los permisos del rol de migración.')
      process.exitCode = 1
    } finally {
      await pool?.end()
    }
  }
}
