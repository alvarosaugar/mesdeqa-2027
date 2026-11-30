/**
 * Valida los datos de la edición (contrato C3).
 * Uso: deno task validate [--json]
 *
 * Sale con código 1 si hay errores: en CI eso bloquea el merge y el despliegue. Los avisos
 * son informativos. Con --json escribe {errores, avisos} para el resumen del PR (fase 3).
 */
import { cargar, lectorDeFicheros, type Problema } from "../lib/datos.ts";
import { validar } from "../lib/validar.ts";

const { conjunto, problemas } = await cargar(".");
const informe = validar(conjunto, lectorDeFicheros("."));
const errores = [...problemas, ...informe.errores];
const avisos = informe.avisos;

if (Deno.args.includes("--json")) {
  console.log(JSON.stringify({ errores, avisos }, null, 2));
} else {
  imprimir(errores, "✗");
  imprimir(avisos, "!");
  const total = conjunto.sesiones.length + conjunto.personas.length +
    conjunto.comunidades.length;
  console.log(
    errores.length
      ? `✗ ${n(errores.length, "error", "errores")} en ${
        n(ficheros(errores), "fichero", "ficheros")
      }`
      : `✓ Datos válidos: ${
        n(conjunto.sesiones.length, "sesión", "sesiones")
      }, ${n(conjunto.personas.length, "persona", "personas")}, ${
        n(conjunto.comunidades.length, "comunidad", "comunidades")
      } (${n(total, "fichero", "ficheros")})`,
  );
  if (avisos.length) console.log(`! ${n(avisos.length, "aviso", "avisos")}`);
}

Deno.exit(errores.length ? 1 : 0);

/** Agrupado por fichero, para corregir uno detrás de otro. */
function imprimir(lista: Problema[], marca: string) {
  const porFichero = Map.groupBy(lista, (p) => p.fichero);
  for (
    const [fichero, ps] of [...porFichero].sort(([a], [b]) =>
      a.localeCompare(b)
    )
  ) {
    console.log(`${marca} ${fichero}`);
    for (const p of ps) {
      console.log(`    ${p.ruta ? `${p.ruta}: ` : ""}${p.mensaje}`);
    }
  }
  if (lista.length) console.log();
}

function ficheros(lista: Problema[]): number {
  return new Set(lista.map((p) => p.fichero)).size;
}

function n(cantidad: number, singular: string, plural: string): string {
  return `${cantidad} ${cantidad === 1 ? singular : plural}`;
}
