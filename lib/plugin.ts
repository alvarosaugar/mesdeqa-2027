/**
 * Plugin de Lume de la edición (opción C de fase 1): antes de renderizar, rellena los
 * bloques marcados con `datos:` en las páginas de bloques y publica el manifiesto
 * `/sesiones.json` (C6).
 *
 * Si los datos no pasan la validación, el build falla: un error de datos nunca llega a
 * la web, aunque alguien construya sin pasar antes `deno task validate`.
 */
import { Page } from "lume/core/file.ts";
import { construir, type Manifiesto } from "./generador.ts";
import { describir, preparar } from "./edicion.ts";

export default function edicion() {
  return (site: Lume.Site) => {
    let manifiesto: Manifiesto | undefined;

    site.preprocess([".html"], async (pages) => {
      const conDatos = pages.filter((p) =>
        Array.isArray(p.data.blocks) &&
        p.data.blocks.some((b: { datos?: string }) => b?.datos)
      );
      if (!conDatos.length) return;

      const { datos, errores } = await preparar(site.src());
      if (errores.length) {
        throw new Error(
          `Los datos de la edición tienen errores (deno task validate):\n${
            describir(errores)
          }`,
        );
      }
      const ahora = Temporal.Now.instant();
      for (const page of conDatos) {
        const resultado = construir(datos, page.data.blocks, ahora);
        page.data.blocks = resultado.blocks;
        manifiesto = resultado.manifiesto;
      }
    });

    site.process([".html"], (_pages, allPages) => {
      if (!manifiesto) return;
      allPages.push(Page.create({
        url: "/sesiones.json",
        content: JSON.stringify(manifiesto, null, 2),
      }));
    });
  };
}
