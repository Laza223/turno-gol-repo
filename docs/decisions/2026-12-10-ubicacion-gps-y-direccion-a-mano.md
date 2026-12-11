# Decisión: la ubicación del complejo la marca el dueño (GPS, mapa o dirección a mano)

**Fecha:** 2026-12-10. **Decide:** Lazar (founder). Complementa [`2026-11-17-ubicacion-toda-argentina.md`](2026-11-17-ubicacion-toda-argentina.md).

## Contexto

Cargar la ubicación seguía siendo lo más frustrante del alta: localidad, después calle, después "Buscar", después elegir de una lista o "tal cual", y el mapa escondido. Cuando ningún buscador conocía la dirección, se guardaba como punto el **centro de la localidad** y "Cómo llegar" (que prioriza el punto) mandaba al jugador a la plaza del pueblo, no a la dirección que había escrito el dueño.

Se evaluaron proveedores pagos antes de decidir:

- **Google Maps Platform**: pide una cuenta de facturación con un pago adelantado; además sus términos no dejan mostrar sus resultados sobre otro mapa ni guardar las coordenadas más de 30 días. Queda para más adelante.
- **TomTom**: en una prueba de 12 direcciones encontró más que Georef, pero sus términos (Distribution Channel and Portal Terms, versión del 2026-12-01) no sirven: la cuenta gratis es solo para evaluación interna (§2.2), la licencia paga cubre apps de seguimiento de vehículos o cargas (§1, §2.1) y prohíbe guardar resultados (§11.4, §11.6.1).

## Decisión

El punto lo marca el dueño y la dirección escrita a mano siempre vale (`src/components/geo/AddressFinder.tsx`):

1. **"Estoy en el complejo"**: el GPS del celular marca el punto. Si el GPS viene con más de 100 m de error, se le pide arrastrar el punto hasta la entrada.
2. **Mapa a la vista**: tocar o arrastrar el punto en la entrada.
3. **Dirección a mano**: se escribe como la conocen los jugadores. Buscar es opcional; sin resultados no traba.
4. **"Probá cómo llega un jugador"**: abre lo mismo que va a abrir el jugador. Si la dirección está mal, la cargó el complejo.

`tenants.location_is_approximate` (migr. 129) marca cuando el punto es solo el centro de la localidad. "Cómo llegar" (`src/lib/booking/directions.ts`) usa el punto si lo marcó el dueño y la dirección escrita si es aproximado; abre el recorrido de Google Maps con un link común (sin API, sin clave, sin facturación). `/explorar` sigue usando el punto, aproximado o no, para ordenar por cercanía.

## Consecuencias

- Sin servicios ni costos nuevos: Georef y OpenStreetMap siguen como buscadores opcionales.
- Los complejos ya cargados quedan con `location_is_approximate = false`: "Cómo llegar" se comporta igual que antes para ellos. Los que tienen guardado el centro de la localidad se pueden detectar comparando contra el dataset de localidades; queda como tarea aparte.
