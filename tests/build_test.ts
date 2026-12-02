/**
 * Integración: `deno task build` de verdad (Lume + TOP + lib/plugin.ts) con los datos de
 * un fixture, y se mira el `_site` resultante.
 *
 * Cubre lo que los tests unitarios no pueden: que el plugin se engancha al build, que TOP
 * pinta lo que le pasa el generador sin volver a escapar ni desescapar, y los invariantes
 * de la web publicada:
 * - nada con `visible: false` llega a `_site` (ni el HTML ni el manifiesto);
 * - un error de datos hace fallar el build y no deja web que desplegar.
 *
 * Necesita permisos de ejecución y escritura, así que va en su propia tarea:
 *   deno task test:build
 * Con `deno task test` (solo lectura) sale como "ignored".
 */
import { assert, assertEquals, assertStringIncludes } from "@std/assert";

const PUEDE = (await Deno.permissions.query({ name: "run", command: "deno" }))
      .state === "granted" &&
  (await Deno.permissions.query({ name: "write" })).state === "granted";

/** Lo que hace falta del repo para construir la web (sin datos ni página). */
const FUENTE = [
  "_config.ts",
  "_data.yml",
  "deno.json",
  "deno.lock",
  "humans.vto",
  "lib",
  "schema",
  "styles",
  "files",
];
const FIXTURE = "tests/fixtures/ejemplo";

async function copiar(desde: string, hasta: string) {
  const info = await Deno.stat(desde);
  if (info.isFile) {
    await Deno.copyFile(desde, hasta);
    return;
  }
  await Deno.mkdir(hasta, { recursive: true });
  for await (const e of Deno.readDir(desde)) {
    await copiar(`${desde}/${e.name}`, `${hasta}/${e.name}`);
  }
}

/** Repo + fixture en una carpeta temporal; `cambiar` toca los datos antes del build. */
async function construir(
  cambiar: (dir: string) => Promise<void> = async () => {},
) {
  const dir = await Deno.makeTempDir({ prefix: "mesdeqa-build-" });
  for (const f of FUENTE) await copiar(f, `${dir}/${f}`);
  for (const f of ["_data", "block_pages", "files"]) {
    await copiar(`${FIXTURE}/${f}`, `${dir}/${f}`);
  }
  await cambiar(dir);
  const { code, stdout, stderr } = await new Deno.Command("deno", {
    args: ["task", "build"],
    cwd: dir,
  }).output();
  const salida = new TextDecoder().decode(stdout) +
    new TextDecoder().decode(stderr);
  return { dir, code, salida };
}

/** Todo el texto de `_site` (HTML, JSON, CSS…), para buscar fugas. */
async function textoDelSitio(dir: string): Promise<string> {
  let todo = "";
  for await (const e of Deno.readDir(dir)) {
    const ruta = `${dir}/${e.name}`;
    if (e.isDirectory) todo += await textoDelSitio(ruta);
    else if (/\.(html|json|xml|txt|css|js)$/.test(e.name)) {
      todo += await Deno.readTextFile(ruta);
    }
  }
  return todo;
}

const existe = (ruta: string) => Deno.stat(ruta).then(() => true, () => false);

Deno.test({
  name: "build con datos válidos",
  ignore: !PUEDE,
  async fn(t) {
    // Una sesión más, visible, con texto plano que parece HTML: tiene que verse literal.
    const { dir, code, salida } = await construir((dir) =>
      Deno.writeTextFile(
        `${dir}/_data/sesiones/prueba-escape.yml`,
        [
          "id: prueba-escape",
          "visible: true",
          "inicio: 2027-06-11T19:00",
          "zona: Europe/Madrid",
          `titulo: '<b>negrita</b> & "comillas"'`,
          "descripcion: Texto.",
          "modalidad: remoto",
          "idioma: es",
          "ponentes: [ana-garcia]",
        ].join("\n"),
      )
    );
    try {
      assertEquals(code, 0, salida);
      const sitio = `${dir}/_site`;
      const html = await Deno.readTextFile(`${sitio}/index.html`);
      const todo = await textoDelSitio(sitio);

      await t.step("pinta la sesión visible, su ponente y su comunidad", () => {
        assertStringIncludes(html, "Performance moderno");
        assertStringIncludes(html, "Ana García");
        assertStringIncludes(html, "Madrid QA");
        assertStringIncludes(html, 'id="agenda"');
      });

      await t.step("nada de la sesión oculta llega a _site", () => {
        for (
          const rastro of [
            "ia-en-testing",
            "IA en testing",
            "Por anunciar",
            "Mexico_City",
          ]
        ) {
          assert(!todo.includes(rastro), `"${rastro}" aparece en _site`);
        }
      });

      await t.step("ni restos del generador (`datos:`, undefined)", () => {
        assert(!html.includes("undefined"), "aparece «undefined»");
        assert(!/\bdatos\b/.test(html), "se ha colado la marca `datos`");
      });

      await t.step(
        "el texto que parece HTML se ve literal, escapado una vez",
        () => {
          // Lume pasa el HTML por un DOM y lo vuelve a escribir: en texto, `&quot;` sale
          // como `"` (no hace falta escaparlo ahí). Lo peligroso (`<`, `&`) sigue escapado.
          assertStringIncludes(
            html,
            '&lt;b&gt;negrita&lt;/b&gt; &amp; "comillas"',
          );
          assert(
            !html.includes("<b>negrita</b>"),
            "el HTML se ha interpretado",
          );
          assert(!html.includes("&amp;lt;"), "escapado dos veces");
        },
      );

      await t.step(
        "publica /sesiones.json con las visibles, en orden",
        async () => {
          const manifiesto = JSON.parse(
            await Deno.readTextFile(`${sitio}/sesiones.json`),
          );
          assertEquals(
            manifiesto.sesiones.map((s: { id: string }) => s.id),
            ["performance-moderno", "prueba-escape"],
          );
        },
      );

      await t.step("copia las imágenes de los datos", async () => {
        assert(await existe(`${sitio}/files/personas/ana-garcia.png`));
        assert(await existe(`${sitio}/files/comunidades/madrid-qa.svg`));
      });
    } finally {
      await Deno.remove(dir, { recursive: true });
    }
  },
});

Deno.test({
  name: "build con datos inválidos: falla y no deja web",
  ignore: !PUEDE,
  async fn() {
    const { dir, code, salida } = await construir(async (dir) => {
      const f = `${dir}/_data/sesiones/performance-moderno.yml`;
      const yml = await Deno.readTextFile(f);
      await Deno.writeTextFile(
        f,
        yml.replace("ponentes: [ana-garcia]", "ponentes: [no-existe]"),
      );
    });
    try {
      assert(code !== 0, "el build debería fallar");
      assertStringIncludes(salida, "_data/sesiones/performance-moderno.yml");
      assertStringIncludes(salida, "no-existe");
      assert(
        !(await existe(`${dir}/_site/index.html`)),
        "hay web que desplegar",
      );
    } finally {
      await Deno.remove(dir, { recursive: true });
    }
  },
});
