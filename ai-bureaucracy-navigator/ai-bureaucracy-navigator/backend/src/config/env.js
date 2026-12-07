import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const backendEnv = path.resolve(__dirname, '../../.env')
const backendEnvLocal = path.resolve(__dirname, '../../.env.local')
const rootEnvLocal = path.resolve(__dirname, '../../../../../.env.local')

// Load backend/.env first so explicit user settings there take precedence
if (fs.existsSync(backendEnv)) {
  dotenv.config({ path: backendEnv })
}

// Fill in any remaining Neon CLI vars (e.g., AWS_* for Object Storage) from .env.local without overwriting backend/.env
if (fs.existsSync(backendEnvLocal)) {
  dotenv.config({ path: backendEnvLocal })
}
if (fs.existsSync(rootEnvLocal)) {
  dotenv.config({ path: rootEnvLocal })
}
