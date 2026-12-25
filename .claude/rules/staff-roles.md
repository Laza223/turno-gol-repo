---
paths:
  - "src/modules/staff/**"
  - "src/app/(admin)/settings/**"
  - "src/app/(admin)/analiticas/**"
---

# Roles de staff

**`staff_role` tiene 2 roles**: `admin` (dueño, acceso total) y `manager` (Encargado: Hoy, grilla, reservas, caja, jugadores). **El manager NO accede a Ajustes, a gestión de Equipo, a Canchas (`/canchas` también exige `requireAdminStaff()`) ni a Reportes** (`/analiticas` y sus dos APIs son solo del dueño); sí ve Hoy, que es la pantalla del mostrador (el checklist de arranque y el tour son solo del dueño). Sin sistema de PIN ni permisos granulares: los dos roles son fijos. En Productos el Encargado repone y da salida de stock pero no agrega, edita ni pausa productos; en Torneos no crea el primero, ni cancela ni borra. Un mismo mail puede estar en varios complejos y elige en `/select-tenant`; `admin` es el dueño del complejo (nombre histórico). El bloqueo de Ajustes es de `settings/layout.tsx` (`requireAdminStaff()`) y cubre por igual la portada `/settings` y todas sus páginas, `/settings/datos` incluida. `settings/canchas` es solo un redirect a `/canchas`.

Detalle: `docs/producto/staff-y-super-admin.md`.
