import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { headerSectionLogo, sectionLogo, type SectionLogoKey } from '../src/lib/section-logos'

const keys: SectionLogoKey[] = ['swap', 'pay', 'getPaid', 'track', 'status', 'guides', 'pools', 'paperWallet', 'privacyTools', 'signals', 'timeMachine', 'rescue', 'verify', 'developers', 'embed', 'monero', 'noJs', 'pairs', 'faq', 'privacyProof']

test('every section logo file exists', () => {
  for (const key of keys) {
    const logo = sectionLogo(key)
    assert.ok(existsSync(join(process.cwd(), 'public', logo.src)), logo.src)
    assert.ok(existsSync(join(process.cwd(), 'public', logo.src512)), logo.src512)
  }
})

const at = (pathname: string, routingHost = 'www.ass-swap.io', previewName: string | null = null) =>
  headerSectionLogo({ pathname, routingHost, previewName })?.key ?? null

test('path routes map to their section logo', () => {
  const cases: Array<[string, string | null]> = [
    ['/', null],
    ['/pay', 'pay'],
    ['/get-paid', 'getPaid'],
    ['/track', 'track'],
    ['/track/abc', 'track'],
    ['/status', 'status'],
    ['/guides', 'guides'],
    ['/guides/some-guide', 'guides'],
    ['/pools', 'pools'],
    ['/paper-wallet', 'paperWallet'],
    ['/tools', 'privacyTools'],
    ['/tools/pgp', 'privacyTools'],
    ['/signals', 'signals'],
    ['/signals/all', 'signals'],
    ['/time-machine', 'timeMachine'],
    ['/rescue', 'rescue'],
    ['/verify', 'verify'],
    ['/developers', 'developers'],
    ['/developers/api', 'developers'],
    ['/embed', 'embed'],
    ['/monero', 'monero'],
    ['/swap', 'pairs'],
    ['/swap/xmr-btc', 'pairs'],
    ['/faq', 'faq'],
    ['/privacy-proof', 'privacyProof'],
    ['/privacy', null],
    ['/wallet', null],
    ['/node', null],
    ['/leprechaun', null]
  ]
  for (const [path, key] of cases) assert.equal(at(path), key, path)
})

test('subdomain hosts and previews map to their section logo', () => {
  assert.equal(at('/', 'signals.ass-swap.io'), 'signals')
  assert.equal(at('/all', 'signals.ass-swap.io'), 'signals')
  assert.equal(at('/', 'pay.ass-swap.io'), 'pay')
  assert.equal(at('/', 'paper.ass-swap.io'), 'paperWallet')
  assert.equal(at('/', 'status.ass-swap.io'), 'status')
  assert.equal(at('/', 'guides.ass-swap.io'), 'guides')
  assert.equal(at('/x', 'guides.ass-swap.io'), 'guides')
  assert.equal(at('/', 'pools.ass-swap.io'), 'pools')
  assert.equal(at('/', 'time-machine.ass-swap.io'), 'timeMachine')
  assert.equal(at('/', 'track.ass-swap.io'), 'track')
  assert.equal(at('/', 'rescue.ass-swap.io'), 'rescue')
  assert.equal(at('/', 'verify.ass-swap.io'), 'verify')
  assert.equal(at('/', 'developers.ass-swap.io'), 'developers')
  assert.equal(at('/', 'node.ass-swap.io'), null)
  assert.equal(at('/', 'ass-swap.example.vercel.app', 'signals'), 'signals')
  assert.equal(at('/', 'someonionaddress.onion'), null)
  assert.equal(at('/signals', 'someonionaddress.onion'), 'signals')
})
