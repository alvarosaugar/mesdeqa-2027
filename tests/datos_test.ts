/**
 * Tests de lib/datos.ts (carga desde disco) junto con validar, sobre ediciones de ejemplo
 * en tests/fixtures/: `ejemplo` (correcta) y `rota` (YAML mal formado, extensión errónea).
 */
import { assertEquals } from "@std/assert";
import { cargar, lectorDeFicheros } from "../lib/datos.ts";
import { validar } from "../lib/validar.ts";

Deno.test("carga la edición de ejemplo y es válida", async () => {
  const raiz = "tests/fixtures/ejemplo";
  const { conjunto, problemas } = await cargar(raiz);
  assertEquals(problemas, []);
  // Ordenadas por nombre de fichero, no por orden de llegada al disco.
  assertEquals(conjunto.sesiones.map((s) => s.nombre), [
    "ia-en-testing",
    "performance-moderno",
  ]);
  assertEquals(conjunto.personas.map((p) => p.nombre), ["ana-garcia"]);
  assertEquals(conjunto.comunidades.map((c) => c.nombre), ["madrid-qa"]);
  assertEquals(conjunto.idsBloques, ["agenda", "ponentes", "organizan"]);
  // YAML sin comillas: la fecha llega como texto.
  assertEquals(
    (conjunto.sesiones[1].datos as { inicio: unknown }).inicio,
    "2027-06-10T19:00",
  );

  const informe = validar(conjunto, lectorDeFicheros(raiz));
  assertEquals(informe.errores, []);
  // La sesión de IA está oculta: su etiqueta no saldrá en la web.
  assertEquals(informe.avisos.map((a) => a.mensaje), [
    "sin sesiones visibles (no salen en la web): ia",
  ]);
});

Deno.test("carga una edición rota sin romperse y explica cada fallo", async () => {
  const { conjunto, problemas } = await cargar("tests/fixtures/rota");
  assertEquals(problemas.map((p) => p.fichero), [
    "_data/sesiones/mal.yml",
    "_data/personas/x.yaml",
  ]);
  assertEquals(problemas[0].mensaje.startsWith("YAML mal formado"), true);
  assertEquals(
    problemas[1].mensaje,
    "solo se admiten ficheros .yml en esta carpeta",
  );
  assertEquals(conjunto.sesiones, []);
  assertEquals(conjunto.comunidades, []); // la carpeta no existe: no es un error
});
