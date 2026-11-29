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
