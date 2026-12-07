import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const backendEnv = path.resolve(__dirname, '../../.env')
const backendEnvLocal = path.resolve(__dirname, '../../.env.local')
const rootEnvLocal = path.resolve(__dirname, '../../../../../.env.local')

if (fs.existsSync(backendEnv)) {
  dotenv.config({ path: backendEnv })
}

// Neon CLI (`neon init` / `neon deploy`) writes provisioned credentials into .env.local
if (fs.existsSync(rootEnvLocal)) {
  dotenv.config({ path: rootEnvLocal, override: true })
}
if (fs.existsSync(backendEnvLocal)) {
  dotenv.config({ path: backendEnvLocal, override: true })
}
