# EleccionesEnDirecto: plan técnico

App web que muestra resultados electorales en España según avanza el escrutinio.

> **Aviso:** no he podido acceder a las webs oficiales desde este entorno (la red está restringida). Los endpoints y formatos se describen según cómo han funcionado en elecciones anteriores. **Hay que comprobarlos de nuevo antes de cada elección**, porque la web de resultados cambia en cada convocatoria.

---

## 0. Antes de escribir código: problemas en el planteamiento

### 0.1 Un dato no puede ser "validado" y "en tiempo real" a la vez
En España hay dos escrutinios, y son procesos distintos:

| | Escrutinio **provisional** | Escrutinio **general** |
|---|---|---|
| Quién lo hace | Ministerio del Interior (con una empresa contratada) | Juntas Electorales Provinciales (o de Zona) |
| Cuándo | La misma noche electoral, a partir de las 20:00 | Empieza al tercer día y dura varios días |
| Validez jurídica | **Ninguna**: es informativo | **Sí**: termina en la proclamación de electos |
| Formato | Web/feed estructurado, se actualiza cada pocos segundos | Actas, BOE, publicaciones de la JEC; casi nunca en formato máquina |

Por tanto, lo que se ve "en directo" **no está validado**, y lo validado **no llega en directo**. Hay que elegir qué se enseña y decirlo claro en la interfaz:
- **Noche electoral:** escrutinio provisional, con la etiqueta "Provisional – Ministerio del Interior" y el % escrutado.
- **Días siguientes:** el estado pasa a "Escrutinio general en curso" y luego a "Proclamado (BOE)" cuando se cargan los datos definitivos.

La app sí puede aplicar **su propia validación técnica** a los datos provisionales (sección 4). Así no se publica un dato corrupto, pero eso no lo convierte en un dato oficial.

### 0.2 "Scraping" no es la estrategia principal, es el último recurso
- La web oficial de resultados es nueva en cada elección. El dominio, la estructura y los endpoints cambian, así que un scraper de HTML de 2023 no sirve en 2027.
- Esa web es una SPA que lee **JSON internos**. Lo sensato es consumir esos JSON (se descubren con las DevTools durante los **simulacros oficiales** de los días previos) y no parsear HTML.
- La vía más robusta es el **servicio de difusión de datos para medios** del Ministerio, que requiere acreditación. Hay que averiguar si un particular o un proyecto independiente puede acceder. Si no puede, el plan depende de endpoints no documentados que pueden cambiar o bloquearse la misma noche.
- Por eso se usa un **patrón adaptador**: cada fuente es un módulo que se puede cambiar sin tocar el resto del sistema.

### 0.3 ¿Qué aporta frente a RTVE, El País, elDiario.es…?
Los grandes medios ya lo hacen muy bien y con acceso privilegiado al feed. Si la app no tiene un diferenciador, es un ejercicio técnico (válido como portfolio, pero hay que saberlo). Posibles diferenciadores:
- Open source, con **API pública y datos descargables** (los medios no lo ofrecen).
- **Simulador de escaños** (D'Hondt) con escenarios: qué pasa si X pierde un 2 %, cuántos votos le faltan a Y para el siguiente escaño en cada provincia ("último escaño" y "votos para el siguiente").
- Comparativa histórica a nivel de municipio o mesa.
- Validación transparente: mostrar las incoherencias detectadas en el dato oficial.

### 0.4 El alcance: no todas las elecciones son iguales
| Tipo | Dificultad | Notas |
|---|---|---|
| Generales (Congreso) | Media | 52 circunscripciones, D'Hondt con barrera del 3 % por circunscripción. Senado: voto limitado, otra lógica |
| Europeas | Baja | Circunscripción única |
| Autonómicas | Alta | **Cada comunidad tiene su sistema y su web** (Andalucía, Cataluña, País Vasco, Galicia… no usan la del Ministerio). Barreras y circunscripciones distintas |
| Municipales | Muy alta | Unos 8.100 municipios, barrera del 5 %, listas abiertas en municipios pequeños, miles de candidaturas locales |

**Recomendación:** que el MVP sea **un solo tipo** (generales al Congreso) y diseñar el modelo de datos para crecer. Las municipales y autonómicas de mayo de 2027 son las siguientes en el calendario, pero son las más difíciles para empezar.

### 0.5 El problema que nadie ve venir: mapear las candidaturas
Un mismo "partido" se presenta con siglas distintas según la provincia (PSC/PSOE, coaliciones de Sumar, UPN/PP en Navarra, coaliciones canarias…). Para dar un total "nacional por partido" hace falta una **tabla de agrupaciones mantenida a mano** para cada elección. Es trabajo manual y es fuente de errores visibles, así que hay que reservarle tiempo.

### 0.6 Aspectos legales
- Los resultados oficiales son información pública reutilizable (Ley 37/2007 de reutilización de la información del sector público). Hay que **citar la fuente** y no presentar el dato como oficial si se ha transformado.
- Hay que respetar las condiciones de uso y no saturar los servidores oficiales: una sola petición central y nunca peticiones desde el navegador de cada usuario.
- Si algún día se publican encuestas, la LOREG (art. 69.7) prohíbe difundirlas los 5 días anteriores a la votación.

---

## 1. Stack

| Capa | Elección | Por qué | Alternativa |
|---|---|---|---|
| Ingesta y validación | **Python 3.12 + httpx (async) + Pydantic v2 + Polars** | Los ficheros históricos del Ministerio son de ancho fijo (`.DAT`), y Python y Polars los procesan muy bien. Pydantic valida esquemas | TypeScript/Node, si quieres un solo lenguaje |
| Planificación de tareas | Bucle async propio con APScheduler, en un proceso | Basta un worker. Celery o Kafka serían sobreingeniería | — |
| Base de datos | **PostgreSQL 16** (snapshots append-only + payload bruto en JSONB) | Auditoría, consultas históricas, rollback | SQLite en desarrollo |
| Estado en caliente | **Redis** (último snapshot + pub/sub) | Lecturas rápidas, coordinación | Opcional en el MVP |
| Distribución | **JSON estáticos precalculados → Cloudflare R2 + CDN** (TTL de 10-15 s) | Escala a millones de usuarios con coste casi nulo; el servidor de origen nunca recibe tráfico de usuarios | S3 + CloudFront |
| Push opcional | SSE desde un servicio ligero | Solo si el polling a la CDN se queda corto (no debería) | WebSockets (más caros y frágiles con picos de tráfico) |
| Frontend | **SvelteKit + TypeScript** (páginas estáticas por territorio + componentes en vivo) | Bundle pequeño: importa en móvil y con 3G la noche electoral. Buen SEO por municipio y provincia | Next.js, si ya dominas React |
| Mapas | **MapLibre GL + PMTiles** (geometrías del IGN/CNIG y del INE) | Sin coste por petición de tiles; un único fichero en la CDN | Leaflet + TopoJSON (más simple, peor rendimiento) |
| Gráficos | **D3** (hemiciclo, barras) o Layer Cake | El hemiciclo no existe hecho en las librerías típicas | Observable Plot |
| Hosting | Worker en un VPS pequeño (Hetzner) o Fly.io; frontend en Cloudflare Pages | Barato y predecible | Railway, Render |
| Observabilidad | Sentry + Uptime Kuma + alertas a Telegram | La noche electoral tienes que enterarte tú antes que los usuarios | Grafana Cloud |
| Pruebas de carga | **k6** | Simular el pico de las 20:00-22:00 | Locust |
| Tipos compartidos | JSON Schema generado desde Pydantic → tipos TypeScript | Una sola fuente de verdad para el contrato de datos | — |

---

## 2. Arquitectura

```
 ┌──────────────────────┐
 │ Fuentes              │
 │ - Feed/JSON Interior │──┐
 │ - Webs autonómicas   │  │  polling 10-30 s, ETag/If-Modified-Since,
 │ - Infoelectoral (hist)│ │  backoff + jitter, un único cliente
 └──────────────────────┘  │
                           ▼
                 ┌───────────────────┐
                 │ Adaptadores       │  un módulo por fuente/elección
                 │ (raw → canónico)  │
                 └─────────┬─────────┘
                           ▼
                 ┌───────────────────┐     ┌──────────────┐
                 │ Validador         │────▶│ Alertas      │
                 │ (reglas, sección 4)│    │ (Telegram)   │
                 └─────────┬─────────┘     └──────────────┘
                           ▼
          ┌────────────────┴────────────────┐
          ▼                                 ▼
 ┌─────────────────┐              ┌──────────────────────┐
 │ PostgreSQL      │              │ Publicador           │
 │ snapshots + raw │              │ genera JSON por      │
 └─────────────────┘              │ territorio → R2/CDN  │
                                  └──────────┬───────────┘
                                             ▼
                                  ┌──────────────────────┐
                                  │ CDN (TTL 10-15 s)    │◀── navegadores
                                  └──────────────────────┘    (polling ligero)
```

**Decisión clave:** los usuarios **nunca** consultan el backend directamente. El worker escribe ficheros como `/live/g2027/nacional.json`, `/live/g2027/prov/28.json`, `/live/g2027/mun/28079.json` y un `/live/g2027/manifest.json` con la marca de tiempo de cada fichero. El cliente lee el manifest cada 15 s y solo descarga lo que ha cambiado. Así, si el worker cae, la web sigue mostrando el último dato bueno.

---

## 3. Modelo de datos canónico

```
Eleccion(id, tipo, fecha, ambito, fuente, estado: provisional|general|proclamado)
Territorio(codigo_ine, nivel: nacional|ccaa|provincia|municipio|distrito|seccion|mesa,
           padre, nombre, escanos_a_elegir)
Candidatura(id, eleccion_id, siglas, denominacion, codigo_oficial, agrupacion_id)
Agrupacion(id, nombre_corto, color)            ← tabla curada a mano (sección 0.5)
Snapshot(id, eleccion_id, territorio, ts_fuente, ts_ingesta, pct_escrutado,
         censo, votantes, abstencion, nulos, blancos, validos, hash_raw, estado_validacion)
Resultado(snapshot_id, candidatura_id, votos, escanos_oficiales, escanos_calculados)
RawPayload(id, fuente, url, ts, body_jsonb, hash)
Incidencia(snapshot_id, regla, severidad, detalle)
```

Los territorios se identifican con **códigos INE** (CCAA, provincia, municipio). Lo que no se puede negociar: **guardar siempre el payload bruto** para poder reprocesarlo si cambia el parser.

---

## 4. Validación propia ("datos validados" técnicamente)

Reglas que se aplican a cada snapshot antes de publicarlo:

1. **Integridad aritmética:** `votantes = válidos + nulos`; `válidos = Σ candidaturas + blancos`; `votantes ≤ censo`.
2. **Monotonía:** `% escrutado` y el número de votos no bajan entre un snapshot y el siguiente. Si bajan, se marca como incidencia y **no se publica**; se mantiene el anterior.
3. **Agregación:** la suma de las provincias coincide con la CCAA y la de las CCAA con el total nacional (con tolerancia mientras dure el escrutinio).
4. **Escaños:** se recalcula D'Hondt con la barrera legal y se compara con los escaños oficiales. Si no coinciden, se publica el oficial y se genera una alerta.
5. **Esquema:** Pydantic rechaza campos que faltan, tipos incorrectos o candidaturas desconocidas.
6. **Saltos anómalos:** variaciones de participación o de % por partido fuera de rango respecto al snapshot anterior. Generan un aviso, pero no bloquean la publicación.

Hay también un **panel de override manual** (protegido) para congelar la publicación, forzar un snapshot concreto o mostrar un aviso a los usuarios.

---

## 5. Fuentes de datos

| Propósito | Fuente | Formato | Uso |
|---|---|---|---|
| En directo (generales/europeas/municipales) | Web oficial de resultados del Ministerio para esa convocatoria (cambia cada vez) / servicio de difusión a medios | JSON (interno o feed) | Adaptador en vivo |
| En directo (autonómicas) | Web de cada comunidad | Varía | Un adaptador por comunidad |
| Histórico | `infoelectoral.interior.gob.es` → área de descargas | ZIP con ficheros `.DAT` de ancho fijo (documentado) | Comparativas, tests, simulación |
| Definitivo | BOE (resultados proclamados), Junta Electoral Central | PDF/HTML | Carga semimanual tras la proclamación |
| Geografía | IGN/CNIG (municipios), INE (secciones censales) | Shapefile/GeoPackage → PMTiles | Mapas |
| Códigos | INE (relación de municipios) | CSV | Tabla de territorios |

---

## 6. Fases

### Fase 0: investigación (1 semana)
- [ ] Decidir la elección objetivo y su fecha.
- [ ] Preguntar al Ministerio por el acceso al servicio de difusión para medios o desarrolladores.
- [ ] Descargar los históricos de 2019 y 2023 (generales) desde Infoelectoral y leer la documentación de los `.DAT`.
- [ ] Analizar con DevTools una web de resultados anterior que siga online, para entender el patrón de los JSON.

### Fase 1: datos y motor (2-3 semanas)
- [ ] Parser de los `.DAT` → modelo canónico → PostgreSQL.
- [ ] Motor D'Hondt (Congreso) + barrera + "votos para el siguiente escaño".
- [ ] **Tests de oro:** el motor tiene que reproducir exactamente los escaños oficiales de 2019-A, 2019-N y 2023 en las 52 circunscripciones.
- [ ] Tabla de agrupaciones curada.

### Fase 2: frontend con datos históricos (3 semanas)
- [ ] Vistas: nacional (hemiciclo + barras), CCAA, provincia, municipio.
- [ ] Mapa coroplético por municipio (ganador y % por partido).
- [ ] Indicador de estado: provisional, general o proclamado, y % escrutado.
- [ ] Rendimiento: < 100 KB de JS inicial y LCP < 2 s en 3G simulado.

### Fase 3: modo en vivo + simulador (2-3 semanas)
- [ ] **Simulador de noche electoral:** a partir del resultado final de 2023 genera un escrutinio progresivo realista (las mesas urbanas y rurales se escrutan a ritmos distintos) y lo sirve como "fuente falsa" con el mismo formato que la real.
- [ ] Adaptador en vivo con conmutador `fuente=simulador|oficial`.
- [ ] Validador + alertas + publicador a R2.
- [ ] Prueba de carga con k6 contra la CDN (p. ej. 50.000 usuarios concurrentes).

### Fase 4: endurecimiento y operativa (1-2 semanas, antes de la elección)
- [ ] Probar el adaptador con el **simulacro oficial** (el Ministerio suele publicar datos de prueba los días previos).
- [ ] Runbook de la noche electoral: qué hacer si la fuente cae, si cambia el formato o si el validador bloquea.
- [ ] Fuente de respaldo (segundo adaptador o carga manual).
- [ ] Ensayo general completo.

### Fase 5: después de la noche electoral
- [ ] Cambiar el estado a "escrutinio general".
- [ ] Cargar los resultados definitivos tras la proclamación y mostrar las diferencias con el provisional (es contenido interesante en sí mismo).

**Total estimado:** unas 10-12 semanas para una persona a tiempo parcial, solo con el Congreso. Si es para mayo de 2027, hay margen, pero no para incluir también municipales y autonómicas.

---

## 7. Riesgos

| Riesgo | Prob. | Impacto | Mitigación |
|---|---|---|---|
| Cambia el formato de la fuente oficial | Alta | Crítico | Adaptadores, simulacro, guardar el raw, override manual |
| Bloqueo por rate limit o WAF | Media | Crítico | Un solo cliente, cabeceras condicionales, intervalo ≥ 10 s, pedir acceso oficial |
| Pico de tráfico | Alta (si tiene éxito) | Alto | Todo estático en la CDN; el origen no recibe usuarios |
| Publicar un dato erróneo | Media | Alto (reputación) | Validador, monotonía, no publicar si hay regresión |
| Errores en el mapeo de candidaturas | Alta | Medio | Tabla curada + test que falle si aparece una candidatura sin agrupación |
| Alcance excesivo | Alta | Alto | MVP solo con el Congreso |

---

## 8. Estructura del repositorio propuesta

```
/ingest            Python: adaptadores, validador, publicador, simulador
  /adapters        interior_live.py, infoelectoral_hist.py, simulator.py, ...
  /engine          dhondt.py, aggregation.py
  /validation      rules.py
  /publish         r2.py, manifest.py
  /tests           golden/ (resultados oficiales 2019-2023)
/web               SvelteKit
/schemas           JSON Schema (generado desde Pydantic) → tipos TS
/data              agrupaciones/*.yaml, territorios (INE)
/infra             docker-compose (postgres, redis), despliegue
/docs              runbook-noche-electoral.md
```
