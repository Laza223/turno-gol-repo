import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isMatchdayCode } from '@/modules/rival/matchday.schema'
import { REFERRAL_CODE_ALPHABET } from '@/modules/referrals/referral.schema'

// `/rival/p/<12>` se reescribe a `/rival/cancha/<12>` (next.config.ts) para que Dark Stadium no
// entre a la página de v1. Si el patrón del rewrite y `isMatchdayCode` se separan, un link de 12
// cae en la página de v1 y da 404 sin ningún error: este test lo ata.
const src = readFileSync(resolve(__dirname, '../../next.config.ts'), 'utf8')
const pattern = /RIVAL_MATCHDAY_CODE_PATTERN = '([^']+)'/.exec(src)?.[1] ?? ''
const rewrite = new RegExp(`^/rival/p/(${pattern})$`)

describe('rewrite de La cancha', () => {
  it('usa el mismo alfabeto y largo que los códigos del partido nuevo', () => {
    const chars = /^\[([^\]]+)\]\{12\}$/.exec(pattern)?.[1] ?? ''
    expect([...chars].sort().join('')).toBe([...REFERRAL_CODE_ALPHABET].sort().join(''))
  })

  it('reescribe a /rival/cancha/:code desde beforeFiles', () => {
    expect(src).toMatch(
      /beforeFiles:\s*\[\s*\{\s*source: `\/rival\/p\/:code\(\$\{RIVAL_MATCHDAY_CODE_PATTERN\}\)`,\s*destination: '\/rival\/cancha\/:code'/,
    )
  })

  it('toma los de 12 y deja los de 10 (v1) y los inválidos en su página', () => {
    for (const code of ['K7M2PQRSTVWX', 'ABCDEFGHJKMN', '234567892345']) {
      expect(isMatchdayCode(code)).toBe(true)
      expect(rewrite.test(`/rival/p/${code}`)).toBe(true)
    }
    for (const code of ['K7M2PQRSTV', 'k7m2pqrstvwx', 'K7M2PQRSTVW0', 'K7M2PQRSTVWXY']) {
      expect(isMatchdayCode(code)).toBe(false)
      expect(rewrite.test(`/rival/p/${code}`)).toBe(false)
    }
  })
})
