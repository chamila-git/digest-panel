import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadConfig } from '../server.mjs'

test('a public address needs an owner password', () => {
  assert.throws(() => loadConfig({ DIGEST_HOST: '0.0.0.0', DIGEST_ORIGIN: 'https://digest.example.com' }), /DIGEST_OWNER_PASSWORD_HASH/)
})

test('a non-loopback origin must use https', () => {
  assert.throws(() => loadConfig({ DIGEST_ORIGIN: 'http://digest.example.com' }), /https/)
  assert.equal(loadConfig({ DIGEST_ORIGIN: 'https://digest.example.com/' }).origin, 'https://digest.example.com')
})

test('reference URL templates merge with the GitHub default', () => {
  const config = loadConfig({ DIGEST_REF_URLS: '{"taskengine":"https://tasks.example.com/{id}"}' })
  assert.equal(config.refUrls.taskengine, 'https://tasks.example.com/{id}')
  assert.match(config.refUrls.github, /github\.com/)
})
