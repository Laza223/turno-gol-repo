/**
 * Dónde va el día en `calendar.hrefTemplate` de `PeriodPicker` ("/caja/cuentas?dia=__dia__").
 *
 * Vive fuera de `PeriodPicker.tsx` a propósito: ese archivo es `'use client'`, y una constante
 * exportada de ahí le llega a un Server Component como referencia de cliente (una función), no
 * como el texto. Cuentas armaba así `?dia=function() { throw … }`.
 */
export const DATE_TOKEN = '__dia__'
