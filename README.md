# Elecciones en Directo

Escrutinio provisional de las generales del 29-N (Congreso), leído directamente de la API pública que usa la web oficial del Ministerio del Interior (`resultados.29neleccionesgenerales.es/backend-difu`).

## Uso
Abre `index.html` en el navegador (doble clic) o sírvelo con `python3 -m http.server`. No hace falta instalar nada.

- `index.html`: en directo. Se actualiza cada 30 s.
- `index.html?demo=2023`: muestra el resultado de 2023 para probar la interfaz antes de que empiece el escrutinio.
- `index.html#p=28`: abre directamente una provincia (código INE).

## Endpoints usados (descubiertos en el bundle de la web oficial)
| Qué | Ruta |
|---|---|
| Catálogo de partidos y colores | `/backend-difu/nomenclator/getPartidosColorAgrup` |
| Escrutinio nacional + 52 provincias | `/backend-difu/scope/data/getScopeData/00000000000000000000000b/1/2/1/1/30` |
| Avances de participación + provincias | `/backend-difu/scope/data/getScopeData/00000000000000000000000b/1/2/0/1/30` |
| Configuración (versión, polling) | `/backend-difu/web/getConfig` |

Formato de la ruta: `getScopeData/{scopeId}/{orden}/{elección: 2=Congreso, 3=Senado}/{momento: 0=día, 1=noche}/{con mapa: 0|1}/{nivel hijos: 30=provincia}`.
En el ámbito nacional los códigos de partido son de *agrupación*; en las provincias, de candidatura.

Son endpoints no documentados: pueden cambiar sin aviso. Responden con `Access-Control-Allow-Origin: *` y bloquean clientes que no parecen un navegador (por ejemplo, `curl` sin User-Agent).
