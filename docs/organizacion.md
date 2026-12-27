# Guía de la organización

Pasos para mantener la web del Mes de QA: qué hacer, en qué orden y cómo comprobar que ha salido
bien. Cada cambio del repo que añade una tarea la documenta aquí en el mismo PR.

> Para entender **cómo funciona** (arquitectura, datos, flujo de labels) ver el [README](../README.md).
> Esta guía es para **hacer** cosas.

## Antes de empezar (una vez por máquina)

1. Instalar [Deno](https://deno.com) 2 y [GitHub CLI](https://cli.github.com) (`gh`).
2. `gh auth login` con la cuenta que administra el repo.
3. Clonar el repo y comprobar que todo está en verde:

   ```sh
   deno task test
   deno task validate
   ```

## Puesta en marcha de un repo (una vez por edición)

1. **Labels:** crear las del flujo de PR y de las issues de alta:

   ```sh
   deno task labels <owner/repo>
   ```

   Comprobar: en *Issues → Labels* aparecen `pendiente-revision`, `pendiente-info`, `validado`,
   `error`, `alta`, `modificacion`, `solicitud` y `aprobar-alta`, con descripción.
   Se puede repetir sin miedo: actualiza las que ya existen y no borra ninguna.
2. **Issue Form de alta:** GitHub solo ofrece las plantillas que están en la **rama por defecto**
   (`main`). Comprobar tras el merge: *Issues → New issue* muestra «Alta de sesión». Si aparece un
   aviso de error en la plantilla, GitHub dice qué campo falla al abrir
   `.github/ISSUE_TEMPLATE/alta.yml` en la web.

## Tareas habituales

### Dar de alta una sesión (Issue Form)

Para la organización, o para pasar un alta que llega por email o documento.

1. *Issues → New issue → Alta de sesión*. Rellenar **una sesión por issue**.
   - Ponente o comunidad que **ya dio otra sesión este año**: basta con el nombre.
   - Sesión **a título personal**: dejar vacío el bloque de comunidad.
   - Fotos y logos: arrastrarlos al campo (GitHub los sube) o pegar una URL `https://`.
   - Enlaces de perfil: uno por línea; el tipo (LinkedIn, GitHub…) se deduce solo.
   - Más de 4 ponentes: el resto en «Comentarios».
   - **Nada privado** (emails, teléfonos): la issue es pública.
2. La issue recibe la label `solicitud`. *(Pendiente: el workflow que la convierte en PR. Hasta
   entonces el alta se pasa a mano a `_data/`.)*

### Añadir, quitar o renombrar una etiqueta temática

Las etiquetas viven en `_data/etiquetas.yml`, pero el Issue Form tiene **su propia copia** de la
lista (una plantilla de GitHub no puede leer datos del repo). Por eso hay que regenerarla:

1. Editar `_data/etiquetas.yml` (`id` en kebab-case, `nombre` como se ve en la web). Para
   renombrar, cambiar solo `nombre`: el `id` es el que usan las sesiones.
2. Regenerar la plantilla:

   ```sh
   deno task issue-form
   ```

3. Comprobar y abrir PR con **los dos ficheros**:

   ```sh
   deno task issue-form --check   # «al día»
   deno task test
   deno task validate             # falla si una sesión usa una etiqueta que ya no existe
   ```

4. *(Cuando exista el formulario externo: actualizar allí la lista a mano.)*

Si se olvida el paso 2, `deno task test` falla con «alta.yml desfasado».

### Cambiar una pregunta del Issue Form

1. Editar `lib/formulario.ts` (nunca `.github/ISSUE_TEMPLATE/alta.yml`: se sobrescribe).
2. `deno task issue-form` y `deno task test`. Si se cambia una etiqueta visible o se añade un
   campo, revisar `lib/issue.ts` (cómo se traduce la respuesta) y sus tests.
3. PR. La plantilla nueva se ve en GitHub tras el merge.

## Pendiente de documentar

Se añade aquí según se monta: crear y renovar el token (PAT), revisar y aprobar un PR de alta
(`validado`), mostrar u ocultar una sesión, añadir grabación o material, formulario externo,
despliegue y qué hacer si falla, actualizar la versión de TOP.
