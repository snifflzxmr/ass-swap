import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { contentSecurityPolicy, documentSecurityHeaders } from '../src/lib/security-headers.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('only the embed routes drop DENY framing headers', () => {
  const previous = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    const app = contentSecurityPolicy(false, 'test-nonce')
    const embed = contentSecurityPolicy(true, 'test-nonce')
    assert.match(app, /frame-ancestors 'none'/)
    assert.match(embed, /frame-ancestors \*/)
    const appHeaders = Object.fromEntries(documentSecurityHeaders(false, 'test-nonce').map(header => [header.key, header.value]))
    const embedHeaders = Object.fromEntries(documentSecurityHeaders(true, 'test-nonce').map(header => [header.key, header.value]))
    assert.equal(appHeaders['X-Frame-Options'], 'DENY')
    assert.equal(embedHeaders['X-Frame-Options'], undefined)
    assert.equal(appHeaders['Strict-Transport-Security'], 'max-age=63072000')
  } finally {
    process.env.NODE_ENV = previous
  }
})

test('the embed page, loader, and framing exceptions stay scoped', () => {
  assert.match(read('src/proxy.ts'), /pathname === '\/embed'/)
  assert.match(read('next.config.ts'), /embed\$/)
  assert.match(read('src/app/embed/page.tsx'), /Widget/)
  assert.match(read('src/components/embed/embed-docs.tsx'), /lep/)
  assert.match(read('src/components/embed/embed-docs.tsx'), /lps/)
  assert.match(read('public/embed.js'), /\/embed\?/)
  assert.equal(read('public/embed.js').includes('/widget?'), false)
  assert.match(read('src/components/footer/footer.tsx'), /\/embed/)
})
