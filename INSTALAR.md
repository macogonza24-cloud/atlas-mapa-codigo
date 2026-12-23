# Instalar Atlas (guía para Claude)

Esta guía es para que la siga Claude Code cuando su usuario le pide instalar Atlas. Atlas es un plugin que le da a Claude un mapa del código: herramientas de solo lectura para buscar, entender archivos y ver el impacto de un cambio.

## Pasos

1. Comprobar Node: `node --version`. Hace falta la 20 o superior. Si falta, decírselo al usuario con el enlace https://nodejs.org y parar.

2. Instalar, de a un comando:

   ```
   claude plugin marketplace add macogonza24-cloud/atlas-mapa-codigo
   claude plugin install atlas@atlas
   ```

3. Comprobar: `claude plugin list` tiene que mostrar `atlas@atlas` como `enabled`.

4. Decirle al usuario estas dos cosas, que tiene que hacer él:
   - Para que no pida permiso cada vez: escribir `/permissions`, entrar a Allow, agregar `mcp__plugin_atlas_mapa` y guardarlo en User settings. No cambiar los permisos por él: es su decisión.
   - Cerrar y volver a abrir Claude Code.

5. Contarle que existe `/atlas:ahorrar`, por si tiene muchos plugins: los apaga y sus skills se traen solo cuando hacen falta. No correrlo sin que lo pida, porque también apaga los conectores de esos plugins. Se deshace con `/atlas:restaurar`.

## Si algo falla

- **`marketplace add` no llega a GitHub:** revisar la conexión o el proxy. Alternativa: `git clone https://github.com/macogonza24-cloud/atlas-mapa-codigo` y pasarle esa carpeta a `claude plugin marketplace add`.
- **Dice que ya existe un marketplace `atlas`:** ya está instalado. Actualizar con `claude plugin marketplace update atlas` y `claude plugin update atlas@atlas`.
- **Las herramientas no aparecen:** falta reiniciar Claude Code.

## Después de instalar

No hace falta configurar nada ni verificar la instalación en cada sesión. Al abrir un repo, Atlas agrega un resumen corto y sus herramientas quedan disponibles.
