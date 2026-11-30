import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isPlainHttp, originOf, publicIPv4, sslipURLs } from './urls.ts'

test('plain http is flagged unless it is this machine', () => {
  assert.equal(isPlainHttp('http://203.0.113.7'), true)
  assert.equal(isPlainHttp('http://video.example.com'), true)
  assert.equal(isPlainHttp('http://192.168.1.20:8080'), true) // a LAN still reaches viewers
  assert.equal(isPlainHttp('https://video.example.com'), false)
  assert.equal(isPlainHttp('http://localhost:8080'), false)
  assert.equal(isPlainHttp('http://app.localhost'), false)
  assert.equal(isPlainHttp('http://127.0.0.1'), false)
  assert.equal(isPlainHttp('http://[::1]:8080'), false)
  assert.equal(isPlainHttp(''), false)
})

test('only public IPv4 addresses count', () => {
  assert.deepEqual(publicIPv4('203.0.113.7'), [203, 0, 113, 7])
  for (const host of [
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '100.64.0.1',
    '169.254.1.1',
    '127.0.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '256.1.1.1',
    'video.example.com',
    '::1',
  ]) {
    assert.equal(publicIPv4(host), null, host)
  }
  assert.deepEqual(publicIPv4('172.32.0.1'), [172, 32, 0, 1])
  assert.deepEqual(publicIPv4('100.128.0.1'), [100, 128, 0, 1])
})

test('sslip.io names are offered for http on a public IPv4 at port 80', () => {
  assert.deepEqual(sslipURLs({ protocol: 'http:', hostname: '203.0.113.7', port: '' }), {
    public_url: 'https://203-0-113-7.sslip.io',
    media_url: 'https://media-203-0-113-7.sslip.io',
  })
  assert.notEqual(sslipURLs({ protocol: 'http:', hostname: '203.0.113.7', port: '80' }), null)
  // Caddy can't answer Let's Encrypt on another port, and https or a name needs nothing.
  assert.equal(sslipURLs({ protocol: 'http:', hostname: '203.0.113.7', port: '8088' }), null)
  assert.equal(sslipURLs({ protocol: 'https:', hostname: '203.0.113.7', port: '' }), null)
  assert.equal(sslipURLs({ protocol: 'http:', hostname: '192.168.1.20', port: '' }), null)
  assert.equal(sslipURLs({ protocol: 'http:', hostname: 'video.example.com', port: '' }), null)
})

test('originOf', () => {
  assert.equal(originOf('https://203-0-113-7.sslip.io/'), 'https://203-0-113-7.sslip.io')
  assert.equal(originOf('nope'), '')
})
