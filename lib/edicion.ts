/**
 * Cargar + validar + dejar los datos listos para el generador. Lo usan el plugin de Lume
 * (build) y `deno task generate`, para que los dos partan exactamente de lo mismo que
 * comprueba `deno task validate`.
 */
import { cargar, lectorDeFicheros, type Problema } from "./datos.ts";
import { validar } from "./validar.ts";
import type { Datos } from "./generador.ts";
import type { Etiqueta, Perfil, Sesion } from "./tipos.ts";

export interface Preparado {
  datos: Datos;
  errores: Problema[];
  avisos: Problema[];
}

export async function preparar(raiz: string): Promise<Preparado> {
  const { conjunto, problemas } = await cargar(raiz);
  const informe = validar(conjunto, lectorDeFicheros(raiz));
  return {
    datos: {
      sesiones: conjunto.sesiones.map((f) => f.datos as Sesion),
      personas: conjunto.personas.map((f) => f.datos as Perfil),
      comunidades: conjunto.comunidades.map((f) => f.datos as Perfil),
      etiquetas: (conjunto.etiquetas?.datos ?? []) as Etiqueta[],
    },
    errores: [...problemas, ...informe.errores],
    avisos: informe.avisos,
  };
}

/** "fichero › campo: mensaje", una línea por error. */
export function describir(problemas: Problema[]): string {
  return problemas
    .map((p) => `${p.fichero}${p.ruta ? ` › ${p.ruta}` : ""}: ${p.mensaje}`)
    .join("\n");
}
