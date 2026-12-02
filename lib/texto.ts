/**
 * Preparar texto que viene de los datos (y antes de formularios) para pintarlo con TOP.
 *
 * Comprobado en fase 1 con TOP 0.4.1: las plantillas Vento de TOP NO escapan el HTML
 * (`{{ event.title }}` con `<script>` lo pinta tal cual) y su filtro `md` deja pasar HTML
 * crudo. `validate` ya rechaza el HTML en los campos markdown; esto es la segunda barrera
 * (defensa en profundidad), y además cubre los campos de texto plano, donde un `<` es
 * legítimo ("a < b") y hay que mostrarlo, no rechazarlo.
 */

const ENTIDADES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Texto plano o URL que TOP pinta con `{{ … }}` (contenido o atributo `href="…"`).
 * Escapar `"` evita que una URL con comillas se salga del atributo.
 */
export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}

/**
 * Texto plano que se inserta DENTRO de un markdown que construye el generador (nombre del
 * lugar, título de un enlace…): se escapa la puntuación de markdown para que un nombre
 * como `[x](javascript:…)` o `**hola**` se lea literal.
 */
export function escaparMarkdown(texto: string): string {
  return texto.replace(/[\\`*_{}[\]()#+\-.!|<>~&]/g, "\\$&");
}

/**
 * Trozos de un markdown, separando el código (``` … ``` y `…`), donde el HTML se muestra
 * como texto y no hay que tocarlo, del resto.
 */
export function trozosMarkdown(
  md: string,
): { codigo: boolean; texto: string }[] {
  const trozos: { codigo: boolean; texto: string }[] = [];
  const codigo = /```[\s\S]*?```|`[^`\n]*`/g;
  let ultimo = 0;
  for (const m of md.matchAll(codigo)) {
    if (m.index > ultimo) {
      trozos.push({ codigo: false, texto: md.slice(ultimo, m.index) });
    }
    trozos.push({ codigo: true, texto: m[0] });
    ultimo = m.index + m[0].length;
  }
  if (ultimo < md.length) {
    trozos.push({ codigo: false, texto: md.slice(ultimo) });
  }
  return trozos;
}

/** Autoenlace de markdown: `<https://…>`, `<mailto:…>`. */
const AUTOENLACE = /^<[a-zA-Z][a-zA-Z0-9+.-]*:[^>\s]*>/;

/**
 * Campo markdown: todo `<` fuera del código que no abre un autoenlace pasa a `&lt;`, así
 * markdown-it no puede interpretarlo como HTML. Se ve igual (`a < b`), pero no ejecuta nada.
 */
export function neutralizarHtml(md: string): string {
  return trozosMarkdown(md)
    .map(({ codigo, texto }) =>
      codigo
        ? texto
        : texto.replace(/</g, (c, i: number, s: string) =>
          AUTOENLACE.test(s.slice(i)) ? c : "&lt;")
    )
    .join("");
}
