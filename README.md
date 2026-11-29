# Elecciones en Directo: 29-N

App web instalable en el móvil (PWA en React) con el escrutinio provisional del **Congreso y el Senado** de las generales del 29 de noviembre de 2026. Lee directamente la API pública que usa la web oficial del Ministerio del Interior (`resultados.29neleccionesgenerales.es/backend-difu`), sin servidor propio.

## Abrirla

- **https://adridata.github.io/EleccionesEnDirecto/** (GitHub Pages, servida desde la rama `gh-pages`).
- **Instalarla:** en iPhone, Safari → Compartir → *Añadir a pantalla de inicio*. En Android, Chrome → ⋮ → *Instalar aplicación*.
- **Resultados de 2023:** selector «Hoy, 29-N / Elecciones de 2023». Mientras no hay escrutinio la app abre en 2023, con un aviso claro de que no son los datos de hoy, y cambia sola cuando empieza. El resultado oficial nacional del Congreso va incluido en la app (`app/src/data/congreso-2023.json`). El de cada provincia y el del Senado se descargan una vez de la API y se guardan en el móvil. `?ver=2023` fuerza esa vista.
- `simple.html` es la primera versión: una sola página, solo el Congreso.

## Qué muestra

- Porcentaje escrutado, participación, votos en blanco y nulos, y hemiciclo con los escaños (Congreso: 350, mayoría de 176; Senado: 208 electos).
- Partidos con votos, escaños y diferencia con 2023.
- Provincias (Congreso) o las 60 circunscripciones (Senado: provincias e islas). En el detalle:
  - **Congreso:** a quién va el último escaño y cuántos votos le faltan al siguiente (cálculo D'Hondt propio).
  - **Senado:** la papeleta con los candidatos ordenados por votos, los electos marcados con ✕ y la distancia entre el último electo y el primero que se queda fuera.
- Avances de participación por provincia.
- Comprobaciones propias de los datos: aritmética, D'Hondt recalculado, electos del Senado, suma territorial frente al total nacional y que el escrutinio no retroceda.

Actualiza cada 30 s y se pausa al bloquear el móvil. El service worker solo guarda la app; los datos siempre se piden a la red.

## Desarrollo

```bash
cd app
npm install
npm run dev      # desarrollo
npm run build    # compila en ../docs
npm run deploy   # compila y publica docs/ en la rama gh-pages (haz commit antes)
```

## Endpoints (deducidos del bundle de la web oficial)

| Qué | Ruta |
|---|---|
| Catálogo de partidos y colores | `/backend-difu/nomenclator/getPartidosColorAgrup` |
| Congreso: España + provincias | `/backend-difu/scope/data/getScopeData/00000000000000000000000b/1/2/1/1/30` |
| Senado: España + provincias / islas | `…/00000000000000000000000b/2/3/1/1/30` y `…/1/70` |
| Senado: una circunscripción (con candidatos) | `…/getScopeData/{scopeId}/2/3/1/0` |
| Avances de participación | `…/00000000000000000000000b/1/2/0/1/30` |

Formato: `getScopeData/{scopeId}/{orden}/{elección: 2 Congreso, 3 Senado}/{0 día, 1 noche}/{con mapa 0|1}/{nivel hijos: 30 provincia, 70 isla}`. En el ámbito nacional los códigos de partido son de *agrupación*; en las circunscripciones, de candidatura.

Son endpoints no documentados y pueden cambiar sin aviso. Responden con `Access-Control-Allow-Origin: *`, pero bloquean clientes que no son un navegador.

**Pendiente de validar con datos reales:** la estructura de las respuestas del Senado se ha deducido de los esquemas del código oficial y se ha probado con datos sintéticos.

## Encuestas

La pestaña **Encuestas** lee `encuestas.json`, que está junto a la app (en la rama `gh-pages`; la fuente es `app/public/encuestas.json`). La app la vuelve a leer cada minuto.

- **Art. 69.7 LOREG:** prohíbe la difusión de sondeos «por cualquier medio de comunicación» desde cinco días antes de la votación hasta el cierre de los colegios. Se discute si alcanza a webs personales. La app tuvo un bloqueo horario hasta las 20:00; se quitó el 29-N a petición del autor, que publica las previsiones en una web personal.
- **Qué muestra:**
  - Por partido, la horquilla de escaños de cada encuesta, la media y, con el escrutinio en marcha, el resultado real.
  - Una clasificación de qué encuesta se acerca más (error medio por partido).
  - Una ficha de cada encuesta con el enlace a su fuente.
- **Actualizarla rápido desde el móvil:** edita `encuestas.json` directamente en la rama `gh-pages` en GitHub; Pages la vuelve a publicar en un minuto. Antes de volver a ejecutar `npm run deploy`, copia esos cambios a `app/public/encuestas.json`, porque el deploy los sobrescribe.

```json
{
  "actualizado": "29-11-2026 20:10",
  "encuestas": [
    {
      "id": "40db-elpais-pie-urna",
      "medio": "El País / SER",
      "encuestadora": "40dB",
      "tipo": "pie de urna",
      "publicada": "2026-11-29",
      "muestra": 10000,
      "fuente": "https://…",
      "verificada": true,
      "partidos": [
        { "siglas": "PP", "escanos": [140, 150], "voto": 33.1 },
        { "siglas": "PSOE", "escanos": 124 }
      ]
    }
  ]
}
```

- `tipo` admite `encuesta`, `tracking` o `pie de urna`.
- `escanos` es un número o una horquilla `[mín, máx]`.
- `voto` es opcional.
- `verificada: false` marca las cifras tomadas de otro medio que las cita, no de la fuente original.
- Las siglas se emparejan con el catálogo oficial de partidos para el color y la comparación. Si no casan, se puede indicar `agr` con el código de agrupación.

## Escrutinio según los medios

La web de Interior no deja leer su API desde otras webs (comprobado desde `github.io` y `raw.githack.com`, también con ficheros estáticos). Por eso, mientras no haya datos oficiales legibles, la vista «Hoy» puede mostrar lo que publican los medios durante el recuento, leído de `escrutinio-medios.json` (fuente: `app/public/escrutinio-medios.json`):

```json
{
  "actualizado": "2026-11-29T21:50:00+01:00",
  "hora": "21:50",
  "escrutado": 62.4,
  "participacion": 70.1,
  "nota": "Texto opcional",
  "fuentes": [{ "medio": "…", "url": "https://…" }],
  "congreso": { "partidos": [{ "siglas": "PP", "escanos": 140, "voto": 33.9 }] },
  "senado": { "partidos": [] }
}
```

La app lo marca siempre como «según los medios, no oficial», con la hora, el % escrutado y las fuentes. Las encuestas se comparan con esos datos. Si algún día la API de Interior se puede leer, los datos oficiales tienen prioridad automáticamente.
