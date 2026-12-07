import '../config/env.js'
import pg from 'pg'

const { Pool } = pg

const connectionString = process.env.DATABASE_URL?.trim()

const useSsl = Boolean(
  connectionString &&
  (connectionString.includes('neon.tech') ||
    connectionString.includes('sslmode=require') ||
    process.env.DB_SSL === 'true'),
)

export const pool = new Pool({
  connectionString: connectionString || undefined,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
})

pool.on('error', (err) => {
  console.error('[Neon DB] Unexpected Postgres pool error:', err.message)
})

export function isDatabaseConfigured() {
  return Boolean(connectionString)
}

export async function query(text, params) {
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured')
  }
  const result = await pool.query(text, params)
  return result.rows
}

export async function checkDatabaseHealth() {
  if (!connectionString) {
    return { connected: false, error: 'DATABASE_URL is not configured' }
  }
  try {
    await pool.query('SELECT 1')
    return { connected: true }
  } catch (err) {
    const message = err?.message || err?.errors?.[0]?.message || err?.code || 'Database connection failed'
    return { connected: false, error: message }
  }
}
