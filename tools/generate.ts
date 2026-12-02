/**
 * Muestra lo que el build va a pintar, sin construir la web (contratos C2 y C3).
 * Uso: deno task generate [--json]
 *
 * Por defecto, los bloques generados en YAML (calendario, ponentes, comunidades), para
 * revisarlos o depurar "¿por qué no sale mi sesión?". Con --json, el manifiesto C6.
 * Sale con código 1 si los datos no validan.
 */
import { parse, stringify } from "@std/yaml";
import { PAGINA } from "../lib/datos.ts";
import { describir, preparar } from "../lib/edicion.ts";
import { construir } from "../lib/generador.ts";

const { datos, errores } = await preparar(".");
if (errores.length) {
  console.error(
    `✗ Los datos no validan (deno task validate):\n${describir(errores)}`,
  );
  Deno.exit(1);
}

const pagina = parse(await Deno.readTextFile(PAGINA)) as {
  blocks: Record<string, unknown>[];
};
let resultado;
try {
  resultado = construir(datos, pagina.blocks, Temporal.Now.instant());
} catch (e) {
  // Página base mal marcada (bloques `datos:`): mensaje, no traza.
  console.error(`✗ ${(e as Error).message}`);
  Deno.exit(1);
}
const { generados, manifiesto } = resultado;

if (Deno.args.includes("--json")) {
  console.log(JSON.stringify(manifiesto, null, 2));
} else {
  // Solo los bloques generados: el resto es la parte fija de la página.
  console.log(stringify({ blocks: generados }, { lineWidth: 100 }));
}
