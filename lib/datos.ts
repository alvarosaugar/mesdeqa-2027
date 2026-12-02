/**
 * Carga de los ficheros de datos de la edición (contrato C1) desde el disco.
 *
 * Solo lee y parsea: no decide si los datos son correctos (eso es lib/validar.ts). Así la
 * lógica de validación se puede probar con datos en memoria, sin carpetas de prueba.
 */
import { parse } from "@std/yaml";

export interface Fichero {
  /** Ruta relativa a la raíz del repo, p. ej. `_data/sesiones/performance-moderno.yml`. */
  ruta: string;
  /** Nombre sin extensión: debe coincidir con el `id`. */
  nombre: string;
  datos: unknown;
}

export interface Conjunto {
  sesiones: Fichero[];
  personas: Fichero[];
  comunidades: Fichero[];
  etiquetas: Fichero | null;
  /** Ids de los bloques fijos de la página: una sesión no puede usar uno (anclas HTML). */
  idsBloques: string[];
}

export interface Problema {
  fichero: string;
  /** Campo dentro del fichero, si aplica: `enlaces[0].url`. */
  ruta?: string;
  mensaje: string;
}

export const CARPETAS = {
  sesiones: "_data/sesiones",
  personas: "_data/personas",
  comunidades: "_data/comunidades",
} as const;
export const ETIQUETAS = "_data/etiquetas.yml";
export const PAGINA = "block_pages/index.yml";

export async function cargar(
  raiz = ".",
): Promise<{ conjunto: Conjunto; problemas: Problema[] }> {
  const problemas: Problema[] = [];

  async function leerYaml(ruta: string): Promise<unknown> {
    const texto = await Deno.readTextFile(`${raiz}/${ruta}`);
    try {
      return parse(texto);
    } catch (e) {
      problemas.push({
        fichero: ruta,
        mensaje: `YAML mal formado: ${(e as Error).message.split("\n")[0]}`,
      });
      return undefined;
    }
  }

  async function leerCarpeta(carpeta: string): Promise<Fichero[]> {
    const ficheros: Fichero[] = [];
    let entradas: Deno.DirEntry[];
    try {
      entradas = await Array.fromAsync(Deno.readDir(`${raiz}/${carpeta}`));
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return [];
      throw e;
    }
    for (
      const entrada of entradas.sort((a, b) => a.name.localeCompare(b.name))
    ) {
      const ruta = `${carpeta}/${entrada.name}`;
      if (!entrada.isFile || !entrada.name.endsWith(".yml")) {
        // Lume también cargaría .yaml o .json como datos: mejor un único formato.
        problemas.push({
          fichero: ruta,
          mensaje: "solo se admiten ficheros .yml en esta carpeta",
        });
        continue;
      }
      const datos = await leerYaml(ruta);
      if (datos === undefined) continue;
      ficheros.push({ ruta, nombre: entrada.name.slice(0, -4), datos });
    }
    return ficheros;
  }

  let etiquetas: Fichero | null = null;
  try {
    const datos = await leerYaml(ETIQUETAS);
    if (datos !== undefined) {
      etiquetas = { ruta: ETIQUETAS, nombre: "etiquetas", datos };
    }
  } catch (e) {
    if (!(e instanceof Deno.errors.NotFound)) throw e;
    problemas.push({ fichero: ETIQUETAS, mensaje: "no existe" });
  }

  const pagina = await leerYaml(PAGINA) as
    | { blocks?: { id?: string }[] }
    | undefined;
  const idsBloques = (pagina?.blocks ?? [])
    .map((b) => b.id)
    .filter((id): id is string => typeof id === "string");

  return {
    conjunto: {
      sesiones: await leerCarpeta(CARPETAS.sesiones),
      personas: await leerCarpeta(CARPETAS.personas),
      comunidades: await leerCarpeta(CARPETAS.comunidades),
      etiquetas,
      idsBloques,
    },
    problemas,
  };
}

/** Lee un fichero publicado (`/files/...`) desde la raíz del repo; null si no existe. */
export function lectorDeFicheros(
  raiz = ".",
): (rutaWeb: string) => Uint8Array | null {
  return (rutaWeb) => {
    try {
      return Deno.readFileSync(`${raiz}${rutaWeb}`);
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return null;
      throw e;
    }
  };
}
