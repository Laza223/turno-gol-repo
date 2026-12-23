import { z } from 'zod'
import { uuid } from '@/shared/validation/primitives'
import { isMatchdayCode } from './matchday.schema'
import { NAME_REF_KINDS, PERSON_REF_KINDS, PERSON_REPORT_REASONS } from './safety.types'

const code = z.string().refine(isMatchdayCode).nullable()

export const personRefSchema = z.object({ kind: z.enum(PERSON_REF_KINDS), ref: uuid, code })

const nameRefSchema = z.object({ kind: z.enum(NAME_REF_KINDS), ref: uuid.nullable(), code })

/** A quién o a qué se denuncia: una persona o un nombre. */
const reportTargetSchema = z.union([personRefSchema, nameRefSchema])

export const personReportSchema = z.object({
  target: reportTargetSchema,
  reason: z.enum(PERSON_REPORT_REASONS),
  alsoBlock: z.boolean(),
})
