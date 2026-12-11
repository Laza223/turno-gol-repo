-- 129: de dónde salió el punto del complejo.
--
-- Cuando el dueño escribe la dirección a mano y ningún buscador la encuentra, el
-- alta guarda como punto el CENTRO de la localidad: alcanza para ordenar por
-- cercanía en /explorar, pero "Cómo llegar" mandaba al jugador a la plaza del
-- pueblo en vez de a la dirección escrita. Con esta marca, "Cómo llegar" busca
-- la dirección escrita en Google Maps cuando el punto es aproximado.
--
-- `false` para todo lo existente: conserva el comportamiento de hoy (el punto
-- manda). Aditiva e inerte hasta que el código la escriba.
--
-- Rollback: ALTER TABLE tenants DROP COLUMN location_is_approximate;

ALTER TABLE tenants
  ADD COLUMN location_is_approximate boolean NOT NULL DEFAULT false;
