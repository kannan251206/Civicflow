import '../config/env.js'
import { Files } from 'files-sdk'
import { neon } from 'files-sdk/neon'

const BUCKET_NAME = process.env.NEON_STORAGE_BUCKET || 'uploads'

let filesClient = null

export function isObjectStorageConfigured() {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID &&
      process.env.AWS_SECRET_ACCESS_KEY &&
      process.env.AWS_ENDPOINT_URL_S3,
  )
}

function getClient() {
  if (!isObjectStorageConfigured()) {
    throw new Error('Neon Object Storage credentials (AWS_*) are not configured')
  }
  if (!filesClient) {
    filesClient = new Files({ adapter: neon({ bucket: BUCKET_NAME }) })
  }
  return filesClient
}

export async function uploadObject(key, buffer, contentType) {
  const client = getClient()
  await client.upload(key, buffer, { contentType })
  return key
}

export async function downloadObject(key) {
  const client = getClient()
  const file = await client.download(key)
  return Buffer.from(await file.arrayBuffer())
}

export async function getPresignedUrl(key, expiresIn = 3600) {
  const client = getClient()
  return client.url(key, { expiresIn })
}

export async function objectExists(key) {
  const client = getClient()
  return client.exists(key)
}

export async function deleteObject(key) {
  const client = getClient()
  await client.delete(key)
}
