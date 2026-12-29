// Adapter for the fixed SQL statements in the Báimù worker. All application
// values, including JSON payloads, go through the driver's parameter binding.
const tokens = /'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\bjson_extract\s*\(\s*body\s*,\s*'\$\.([a-z_]\w*)'\s*\)|\b(from|join|into|update)(\s+)(owner_binding|version_lock|docs|auth_users|auth_sessions|auth_limits|auth_states)\b|\?/gi

function compile(sql) {
  let arity = 0
  const text = sql.replace(tokens, (token, field, action, separator, table) => {
    if (token === '?') return '$' + (++arity)
    if (table) return action + separator + 'baimu.' + table
    if (!field) return token
    // SQLite's json_extract yields typed numeric values for these two fields.
    // The rest of the extracted properties are text, including ISO timestamps.
    const value = "(body::json ->> '" + field + "')"
    if (field === 'googleNext') return '(' + value + '::bigint)'
    if (field === 'packageLesson') return '(' + value + '::boolean::integer)'
    return value
  })
  return { text, arity }
}

function normalize(result) {
  const rows = result.rows || []
  // pg returns int8 as strings. Normalize safe millisecond values locally
  // without changing type parsers for other consumers of the shared pool.
  for (const field of result.fields || []) {
    if (field.dataTypeID !== 20) continue
    for (const row of rows) {
      const value = row[field.name]
      if (value != null && Number.isSafeInteger(Number(value))) row[field.name] = Number(value)
    }
  }
  return {
    success: true,
    results: rows,
    meta: { changes: result.command === 'SELECT' ? 0 : result.rowCount ?? result.affectedRows ?? 0 }
  }
}

export function postgresDB(pool) {
  const statements = new WeakMap()
  async function execute(client, statement) {
    const { text, arity, values } = statements.get(statement)
    if (arity !== values.length) throw new TypeError('Incorrect SQL parameter count')
    return normalize(await client.query(text, values))
  }
  function prepared(query, values = []) {
    const statement = {
      bind(...params) { return prepared(query, params) },
      run() { return execute(pool, statement) },
      all() { return execute(pool, statement) },
      async first(column) {
        const row = (await execute(pool, statement)).results[0]
        if (!row) return null
        return column === undefined ? row : row[column] ?? null
      }
    }
    statements.set(statement, { ...query, values })
    return statement
  }
  return {
    prepare(sql) { return prepared(compile(sql)) },
    async batch(batch) {
      if (!batch.length) return []
      for (const statement of batch) {
        if (!statements.has(statement)) throw new TypeError('Invalid SQL statement in batch')
      }
      // Read the revision and documents from the same snapshot. For writes,
      // READ COMMITTED lets a competing revision update affect zero rows so
      // that the existing version-ticket loop can safely retry its transaction.
      const reads = batch.every(s => /^\s*SELECT\b/i.test(statements.get(s).text))
      const client = await pool.connect()
      let damaged
      try {
        await client.query(reads ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN ISOLATION LEVEL READ COMMITTED')
        const results = []
        for (const statement of batch) results.push(await execute(client, statement))
        await client.query('COMMIT')
        return results
      } catch (error) {
        try { await client.query('ROLLBACK') } catch (rollbackError) { damaged = rollbackError }
        throw error
      } finally {
        client.release(damaged)
      }
    }
  }
}
