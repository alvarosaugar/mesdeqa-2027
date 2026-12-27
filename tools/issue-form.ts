/**
 * Genera la plantilla del Issue Form de alta (.github/ISSUE_TEMPLATE/alta.yml) a partir de
 * lib/formulario.ts y _data/etiquetas.yml.
 * Uso: deno task issue-form (escribe el fichero) · deno task issue-form --check (solo
 * comprueba que está al día; sale con error si no).
 * Hay que regenerarla al cambiar el formulario o la lista de etiquetas.
 */
import { parse } from "@std/yaml";
import { ETIQUETAS } from "../lib/datos.ts";
import { plantillaIssue } from "../lib/formulario.ts";
import type { Etiqueta } from "../lib/tipos.ts";

export const PLANTILLA = ".github/ISSUE_TEMPLATE/alta.yml";

const etiquetas = parse(await Deno.readTextFile(ETIQUETAS)) as Etiqueta[];
const nueva = plantillaIssue(etiquetas);

if (Deno.args.includes("--check")) {
  let actual = "";
  try {
    actual = await Deno.readTextFile(PLANTILLA);
  } catch { /* no existe: desfasada */ }
  if (actual !== nueva) {
    console.error(
      `✗ ${PLANTILLA} no está al día: ejecuta deno task issue-form`,
    );
    Deno.exit(1);
  }
  console.log(`✓ ${PLANTILLA} al día`);
} else {
  await Deno.mkdir(".github/ISSUE_TEMPLATE", { recursive: true });
  await Deno.writeTextFile(PLANTILLA, nueva);
  console.log(`✓ ${PLANTILLA} generada`);
}
