import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const DIR = join(process.cwd(), 'supabase/templates')
const read = (file: string) => readFileSync(join(DIR, file), 'utf-8')

describe('plantillas de mail de Supabase', () => {
  // Go las parsea enteras, comentarios incluidos: una doble llave adentro de un comentario puede
  // romper la plantilla y GoTrue manda callado su mail por defecto, en inglés.
  it.each(readdirSync(DIR).filter((f) => f.endsWith('.html')))(
    '%s no tiene dobles llaves en comentarios',
    (file) => {
      const comments = read(file).match(/<!--[\s\S]*?-->/g) ?? []
      expect(comments.filter((c) => c.includes('{{') || c.includes('}}'))).toEqual([])
    },
  )

  it.each(['magic_link.html', 'confirmation.html'])(
    '%s manda solo el código cuando lo pide la app',
    (file) => {
      const template = read(file)
      const start = template.indexOf('{{ if eq .RedirectTo "turnogol://ingreso" -}}')
      expect(start).toBeGreaterThan(-1)
      const appBranch = template.slice(start, template.indexOf('{{- else -}}', start))
      expect(appBranch).toContain('{{ .Token }}')
      expect(appBranch).toContain('Tu código para entrar a TurnoGol')
      expect(appBranch).not.toContain('<a ')
      expect(appBranch).not.toContain('.TokenHash')
    },
  )

  it.each(['magic_link.html', 'confirmation.html'])(
    '%s conserva el enlace de la web y cierra todos los bloques',
    (file) => {
      const template = read(file)
      const actions = template.match(/\{\{[\s\S]*?\}\}/g) ?? []
      const count = (re: RegExp) => actions.filter((a) => re.test(a)).length
      expect(count(/^\{\{-?\s*if\b/)).toBe(count(/^\{\{-?\s*end\b/))
      const webBranch = template.slice(template.indexOf('{{- else -}}'))
      expect(webBranch).toContain('href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=')
      expect(webBranch).not.toContain('{{ .Token }}')
    },
  )
})
