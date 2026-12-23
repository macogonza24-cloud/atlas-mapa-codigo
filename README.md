# Atlas

Un mapa de tu código para Claude, en el chat o en Claude Code. Claude deja de leer archivos enteros para ubicarse: pregunta dónde está algo, quién lo usa y qué se rompe si cambia, y recibe la respuesta en pocas líneas.

![Mapa de Excalidraw hecho con Atlas](media/grafo-excalidraw.png)

*Excalidraw visto por Atlas: cada punto es un archivo y cada línea, un uso.*

- **Se actualiza solo.** Relee únicamente los archivos que cambiaron, vengan de Claude, del editor o de git.
- **No gasta tokens en mantenerse.** El mapa lo calcula tu PC, sin IA.
- **No manda tu código a ningún lado.** No usa internet; Claude solo ve las respuestas que pide.
- **No ensucia tu proyecto.** El índice vive dentro de `.git`, o en la carpeta temporal si no usás Git.

## Instalar en Claude (el chat normal)

Solo hace falta la [app de escritorio de Claude](https://claude.com/download), en Windows o Mac. No hay que instalar Node ni nada más. En la página web o el celular solos no funciona, porque el código está en tu computadora.

1. Bajá [**atlas.mcpb**](https://github.com/macogonza24-cloud/atlas-mapa-codigo/releases/latest/download/atlas.mcpb).
2. Doble clic en el archivo y tocá **Instalar**. Si no se abre: en Claude, Configuración → App de escritorio → Extensiones (Administrar) → Configuración avanzada → Instalar extensión, y elegí el archivo.
3. Elegí la carpeta que contiene tus proyectos.
4. Abrí un chat y probá: *«Con Atlas, dame un panorama del proyecto NOMBRE»*, con el nombre de la carpeta de tu proyecto.

La primera vez Claude pide permiso para cada herramienta: podés elegir «permitir siempre». Atlas lee el código pero nunca lo modifica.

**Para que lo use siempre sin que se lo pidas**, pegá esto en Configuración → Instrucciones para Claude:

```
Cuando te pregunte por el código de mis proyectos, usá Atlas (buscar, ver,
impacto, panorama) antes de pedirme archivos o leerlos enteros. No verifiques
si está instalado: usalo directo.
```

## Instalar en Claude Code

Solo si usás Claude Code, que es la herramienta de programación. Hace falta [Node](https://nodejs.org) 20 o más.

```
/plugin marketplace add macogonza24-cloud/atlas-mapa-codigo
/plugin install atlas@atlas
```

Después: `/permissions` → Allow → `mcp__plugin_atlas_mapa` → User settings, y reiniciar. También podés pedirle que lo instale él: «Leé https://raw.githubusercontent.com/macogonza24-cloud/atlas-mapa-codigo/main/INSTALAR.md y seguí los pasos».

## Qué le podés preguntar

- «¿Qué se rompe si cambio la función `calcularTotal`?»
- «¿Qué pantallas usan la tabla `pedidos`?»
- «¿Dónde se valida el login?»
- «¿Qué código no usa nadie?»
- «Revisá mis cambios contra `main` y decime qué tengo que probar.»

| Herramienta | Qué hace |
|---|---|
| `buscar` | Encuentra código por nombre, idea o texto. Cruza español e inglés: "pedido" también encuentra `request` |
| `ver` | Ficha de un archivo, función, `ruta:/home`, `tabla:pedidos` o `modelo:sale.order` |
| `impacto` | Qué depende de algo, o qué afectan los cambios sin commitear |
| `panorama` | Resumen, rutas, tablas, código sin uso, ciclos e imports rotos |
| `habilidad` | Trae una skill apagada cuando la tarea la necesita |

En Claude Code, además, si una edición deja un import roto, Claude se entera en el momento.

**Entiende:** TypeScript, JavaScript, React, Expo, Next, HTML con scripts, PHP, Python, Odoo y SQL, incluido el que está escrito dentro del código.

## Cuánto ahorra

Medido en repos públicos. Los tokens se estiman en caracteres / 4.

| | [Excalidraw](https://github.com/excalidraw/excalidraw) | [Monica](https://github.com/monicahq/monica) |
|---|---|---|
| Lenguaje principal | TypeScript | PHP |
| Entender un archivo largo | 5.113 → 637 tokens | 3.546 → 309 tokens |
| Saber quién usa una función | 1.589 → 183 tokens | 3.290 → 454 tokens |

**Eso no es el ahorro total.** Buscar y leer código es solo una parte de lo que gasta una sesión; el resto es razonar, escribir y releer la conversación. Lo razonable es esperar entre 5 y 10 % del total, más si trabajás en repos grandes. Es una estimación hecha con sesiones de Claude Code; en el chat no está medido, y solo ahorra cuando hablás de código.

**Exactitud:** en Excalidraw, sobre una muestra de 500 símbolos, encontró el 99,9 % de los usos que encuentra el motor de VS Code, y el 99,9 % de los que informó eran correctos.

## Opcional, solo en Claude Code: skills bajo demanda

Si tenés muchos plugins, sus listas de skills viajan en cada mensaje. Este comando los apaga y Claude trae cada skill solo cuando la tarea la pide:

```
/atlas:ahorrar
```

Para volver todo como estaba: `/atlas:restaurar`.

- También apaga los conectores que traen esos plugins.
- Deja prendidos los que controlan acciones antes de que ocurran, porque pueden ser una protección.
- No quites los plugins de tu cuenta de claude.ai: se borran del disco y Atlas no puede traer sus skills.

## Actualizar y desinstalar

En el chat: bajá el `atlas.mcpb` nuevo y volvé a instalarlo. Para sacarlo, la misma pantalla de Extensiones.

En Claude Code:

```
/plugin marketplace update atlas
/plugin update atlas@atlas
```

```
/plugin uninstall atlas@atlas
```

Si usaste `/atlas:ahorrar`, corré `/atlas:restaurar` antes de desinstalar.

## Límites

- `~` en una respuesta marca una unión hecha por nombre, sin certeza. Pasa sobre todo en PHP y Python.
- "Sin uso" es una pista: no ve usos dinámicos ni desde otros repos.
- No sigue llamadas entre repos distintos.
- Las respuestas están en español.

## Cómo funciona

1. Cada archivo se analiza con un parser de verdad (el de TypeScript, o tree-sitter para PHP y Python) y se anota qué define y qué usa.
2. En cada consulta se compara fecha y tamaño de los archivos, y se releen solo los que cambiaron.
3. Con esas anotaciones se arma el grafo completo en memoria y se contesta.

De las constantes se guarda el nombre, nunca el valor, para no copiar claves al índice.

Para comprobar los números:

```
node --test test/atlas.test.js
node test/precision.js <repo> "" 10
node test/medir.js <repo>
```

`precision.js` necesita que el repo tenga sus dependencias instaladas.

## Licencia

[MIT](LICENSE). `vendor/` incluye TypeScript (Apache-2.0) y tree-sitter con sus gramáticas (MIT), con sus licencias.

Proyecto independiente, sin relación con Anthropic. Nació como alternativa a [Graphify](https://github.com/Graphify-Labs/graphify).
