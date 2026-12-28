import { expect, test } from 'vitest'
import { checkHealth } from './health'

test('checks the API through the local proxy', async () => {
  let path
  const result = await checkHealth(async url => {
    path = url
    return Response.json({ status: 'ok' })
  })
  expect(path).toBe('/health')
  expect(result).toBe(true)
})

test('handles unavailable or malformed responses', async () => {
  expect(await checkHealth(async () => Response.error())).toBe(false)
  expect(await checkHealth(async () => new Response('invalid'))).toBe(false)
  expect(await checkHealth(async () => Promise.reject())).toBe(false)
})
