import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const roots = [
  'src/lib/social',
  'src/app/social',
  'src/app/api/social',
  'src/components/social'
]

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) out.push(...walk(path))
    else if (/\.(ts|tsx)$/.test(name)) out.push(path)
  }
  return out
}

test('Social code does not log request data or store IPs and user agents', () => {
  const files = roots.flatMap(root => walk(join(process.cwd(), root)))
  assert.ok(files.length > 10)
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    assert.equal(/console\.(log|error|warn|info|debug)/.test(source), false, file)
    assert.equal(/user-agent|user_agent|x-forwarded-for|cf-connecting-ip|x-real-ip/i.test(source), false, file)
    assert.equal(/insert into .*log/i.test(source), false, file)
  }
  const schema = readFileSync(join(process.cwd(), 'src/lib/social/db.ts'), 'utf8')
  assert.equal(/ip_address|user_agent|exif|filename|original_name/i.test(schema), false)
  const media = readFileSync(join(process.cwd(), 'src/lib/social/db.ts'), 'utf8')
  assert.match(media, /create table if not exists social_media/)
  assert.equal(/social_media[\s\S]*created_at/.test(media.split('social_media_blobs')[0] ?? ''), false)
})
