/**
 * Validación de los datos de la edición en conjunto (contrato C3: `deno task validate`).
 *
 * Primero la forma de cada fichero (JSON Schema, lib/esquema.ts); después lo que un esquema
 * no puede ver: que el id coincida con el fichero, que las referencias existan, que las
 * imágenes estén y sean lo que dicen ser, que la fecha y la zona horaria sean reales y que
 * los textos no traigan HTML crudo.
 *
 * Es una función pura: recibe los datos ya cargados y una función para leer ficheros, así
 * que los tests no necesitan carpetas de prueba.
 */
import { type Tipo, validarEsquema } from "./esquema.ts";
import type { Conjunto, Fichero, Problema } from "./datos.ts";

export interface Informe {
  /** Impiden el merge y el despliegue. */
  errores: Problema[];
  /** Informativos (para el resumen del PR): no hacen fallar. */
  avisos: Problema[];
}

export type LeerFichero = (rutaWeb: string) => Uint8Array | null;

// Tipos mínimos de lo que ya ha pasado el esquema.
interface Enlace {
  tipo: string;
  url: string;
}
interface Sesion {
  id: string;
  visible: boolean;
  inicio: string;
  zona: string;
  descripcion: string;
  etiquetas?: string[];
  material?: { fichero?: string }[];
  ponentes: string[];
  comunidades?: string[];
}
interface Perfil {
  id: string;
  visible: boolean;
  bio: string;
  imagen: string;
  enlaces?: Enlace[];
}
interface Etiqueta {
  id: string;
}

/** Límites de tamaño: las imágenes de 2025 pesan como mucho 365 KB. */
export const MAX_IMAGEN = 1024 * 1024;
export const MAX_MATERIAL = 10 * 1024 * 1024;

export function validar(conjunto: Conjunto, leer: LeerFichero): Informe {
  const errores: Problema[] = [];
  const avisos: Problema[] = [];
  const error = (fichero: string, mensaje: string, ruta?: string) =>
    errores.push({ fichero, ruta, mensaje });
  const aviso = (fichero: string, mensaje: string) =>
    avisos.push({ fichero, mensaje });

  /**
   * Forma de cada fichero + id = nombre del fichero. Devuelve solo los que pasan el
   * esquema: las comprobaciones siguientes asumen esa forma. Los que fallan siguen
   * contando como "existentes" para las referencias (por su nombre de fichero), para no
   * encadenar errores del tipo "el ponente no existe" por un fallo que ya se ha contado.
   */
  function validos<T extends { id: string }>(ficheros: Fichero[], tipo: Tipo) {
    const ok: { fichero: Fichero; datos: T }[] = [];
    for (const f of ficheros) {
      const fallos = validarEsquema(tipo, f.datos);
      for (const e of fallos) error(f.ruta, e.mensaje, e.ruta);
      if (fallos.length) continue;
      const datos = f.datos as T;
      if (datos.id !== f.nombre) {
        error(
          f.ruta,
          `debe coincidir con el nombre del fichero: "${f.nombre}" (o renombra el fichero a ${datos.id}.yml)`,
          "id",
        );
        continue;
      }
      ok.push({ fichero: f, datos });
    }
    return ok;
  }

  const sesiones = validos<Sesion>(conjunto.sesiones, "sesion");
  const personas = validos<Perfil>(conjunto.personas, "persona");
  const comunidades = validos<Perfil>(conjunto.comunidades, "comunidad");

  // --- Etiquetas -----------------------------------------------------------------------
  const etiquetas = new Set<string>();
  if (conjunto.etiquetas) {
    const f = conjunto.etiquetas;
    const fallos = validarEsquema("etiquetas", f.datos);
    for (const e of fallos) error(f.ruta, e.mensaje, e.ruta);
    if (!fallos.length) {
      (f.datos as Etiqueta[]).forEach(({ id }, i) => {
        if (etiquetas.has(id)) {
          error(f.ruta, `etiqueta repetida: "${id}"`, `[${i}].id`);
        }
        etiquetas.add(id);
      });
    }
  }

  // --- Ids que chocarían en el HTML ----------------------------------------------------
  // Personas y comunidades se pintan con modales `dialog-<id>`: un mismo id en las dos
  // abriría el modal equivocado. Las sesiones son anclas `#<id>`: no pueden coincidir con
  // el id de un bloque fijo (#agenda, #contacto…).
  const idsPersonas = new Set(conjunto.personas.map((f) => f.nombre));
  const idsComunidades = new Set(conjunto.comunidades.map((f) => f.nombre));
  for (const { fichero, datos } of comunidades) {
    if (idsPersonas.has(datos.id)) {
      error(
        fichero.ruta,
        `ya lo usa una persona (_data/personas/${datos.id}.yml): en la web chocarían; usa otro id`,
        "id",
      );
    }
  }
  const idsBloques = new Set(conjunto.idsBloques);
  for (const { fichero, datos } of sesiones) {
    if (idsBloques.has(datos.id)) {
      error(
        fichero.ruta,
        `es el id de un bloque de la página (#${datos.id}); usa otro`,
        "id",
      );
    }
  }

  // --- Sesiones: referencias, fecha y zona, textos, material ---------------------------
  const visiblesPorPersona = new Map<string, number>();
  const visiblesPorComunidad = new Map<string, number>();
  const usadasPorPersona = new Set<string>();
  const usadasPorComunidad = new Set<string>();
  const etiquetasUsadas = new Set<string>();
  const personaVisible = new Map(
    personas.map(({ datos }) => [datos.id, datos.visible]),
  );
  const comunidadVisible = new Map(
    comunidades.map(({ datos }) => [datos.id, datos.visible]),
  );

  for (const { fichero, datos: s } of sesiones) {
    const r = fichero.ruta;

    s.ponentes.forEach((id, i) => {
      usadasPorPersona.add(id);
      if (!idsPersonas.has(id)) {
        error(r, `no existe _data/personas/${id}.yml`, `ponentes[${i}]`);
      } else if (s.visible && personaVisible.get(id) === false) {
        error(
          r,
          `la sesión es visible pero ${id} está oculta (visible: false): ponla visible o quítala de la sesión`,
          `ponentes[${i}]`,
        );
      }
      if (s.visible) {
        visiblesPorPersona.set(id, (visiblesPorPersona.get(id) ?? 0) + 1);
      }
    });

    (s.comunidades ?? []).forEach((id, i) => {
      usadasPorComunidad.add(id);
      if (!idsComunidades.has(id)) {
        error(r, `no existe _data/comunidades/${id}.yml`, `comunidades[${i}]`);
      } else if (s.visible && comunidadVisible.get(id) === false) {
        error(
          r,
          `la sesión es visible pero ${id} está oculta (visible: false): ponla visible o quítala de la sesión`,
          `comunidades[${i}]`,
        );
      }
      if (s.visible) {
        visiblesPorComunidad.set(id, (visiblesPorComunidad.get(id) ?? 0) + 1);
      }
    });

    (s.etiquetas ?? []).forEach((id, i) => {
      if (s.visible) etiquetasUsadas.add(id);
      if (conjunto.etiquetas && !etiquetas.has(id)) {
        error(
          r,
          `"${id}" no está en _data/etiquetas.yml: añádela a la lista en este PR o usa otra`,
          `etiquetas[${i}]`,
        );
      }
    });

    const fecha = revisarFecha(s.inicio, s.zona);
    if (fecha) error(r, fecha.mensaje, fecha.ruta);

    for (const m of revisarMarkdown(s.descripcion)) error(r, m, "descripcion");

    (s.material ?? []).forEach((m, i) => {
      if (!m.fichero) return;
      const fallo = revisarFichero(m.fichero, leer, MAX_MATERIAL);
      if (fallo) error(r, fallo, `material[${i}].fichero`);
    });
  }

  // --- Personas y comunidades: imagen, textos, uso -------------------------------------
  const perfiles = [
    {
      lista: personas,
      carpeta: "personas",
      visibles: visiblesPorPersona,
      usadas: usadasPorPersona,
    },
    {
      lista: comunidades,
      carpeta: "comunidades",
      visibles: visiblesPorComunidad,
      usadas: usadasPorComunidad,
    },
  ];
  for (const { lista, carpeta, visibles, usadas } of perfiles) {
    for (const { fichero, datos: p } of lista) {
      const r = fichero.ruta;

      // El esquema ya obliga a /files/<carpeta>/<algo>.<ext>; aquí, que <algo> sea el id.
      const nombreImagen = p.imagen.slice(`/files/${carpeta}/`.length).replace(
        /\.[^.]+$/,
        "",
      );
      if (nombreImagen !== p.id) {
        error(
          r,
          `la imagen debe llamarse como el id: /files/${carpeta}/${p.id}.<ext>`,
          "imagen",
        );
      } else {
        const fallo = revisarFichero(p.imagen, leer, MAX_IMAGEN);
        if (fallo) error(r, fallo, "imagen");
      }

      for (const m of revisarMarkdown(p.bio)) error(r, m, "bio");

      if (!usadas.has(p.id)) {
        aviso(r, "ninguna sesión la referencia: ¿sobra?");
      } else if (p.visible && !visibles.get(p.id)) {
        aviso(
          r,
          "no tiene sesiones visibles: no saldrá en la web hasta que tenga alguna",
        );
      }
    }
  }

  if (conjunto.etiquetas) {
    const sinSesiones = [...etiquetas].filter((id) => !etiquetasUsadas.has(id));
    if (sinSesiones.length) {
      aviso(
        conjunto.etiquetas.ruta,
        `sin sesiones visibles (no salen en la web): ${sinSesiones.join(", ")}`,
      );
    }
  }

  return { errores, avisos };
}

/**
 * Fecha y hora locales + zona IANA reales. El esquema solo comprueba el formato: aquí,
 * que el 2027-02-30 no existe, que la zona existe y que la hora no cae en el salto del
 * cambio de hora (02:30 del último domingo de marzo en Madrid no existe; en octubre,
 * esa hora ocurre dos veces).
 */
export function revisarFecha(
  inicio: string,
  zona: string,
): { ruta: string; mensaje: string } | null {
  let local: Temporal.PlainDateTime;
  try {
    local = Temporal.PlainDateTime.from(inicio, { overflow: "reject" });
  } catch {
    return { ruta: "inicio", mensaje: `esa fecha no existe: ${inicio}` };
  }
  try {
    Temporal.Now.zonedDateTimeISO(zona);
  } catch {
    return {
      ruta: "zona",
      mensaje:
        `zona horaria desconocida: ${zona} (usa una IANA, p. ej. Europe/Madrid)`,
    };
  }
  try {
    local.toZonedDateTime(zona, { disambiguation: "reject" });
  } catch {
    return {
      ruta: "inicio",
      mensaje:
        `en ${zona} esa hora no existe o se repite por el cambio de hora: elige otra`,
    };
  }
  return null;
}

/**
 * El markdown de TOP/Lume deja pasar HTML crudo (comprobado: un `<script>` en una
 * descripción llega tal cual a la web). Los textos vienen de formularios: no se admite
 * HTML y los enlaces solo pueden ser https, mailto o internos.
 */
export function revisarMarkdown(texto: string): string[] {
  const problemas: string[] = [];
  // El código (```…``` y `…`) puede mostrar HTML como texto: no cuenta.
  const sinCodigo = texto.replace(/```[\s\S]*?```/g, "").replace(
    /`[^`\n]*`/g,
    "",
  );

  // Etiquetas HTML, comentarios y declaraciones; no `a < b` ni autoenlaces `<esquema:…>`
  // (esos los revisa la comprobación de enlaces de abajo).
  const html = sinCodigo.match(
    /<(?![a-zA-Z][a-zA-Z0-9+.-]*:)[a-zA-Z!/?][^>]*>/,
  );
  if (html) {
    problemas.push(`no se admite HTML (${html[0].slice(0, 40)}): usa markdown`);
  }

  const urls = [
    ...sinCodigo.matchAll(/\]\(\s*<?([^)\s>]+)/g), // [texto](url)
    ...sinCodigo.matchAll(/^\s*\[[^\]]+\]:\s*<?(\S+?)>?\s*$/gm), // [ref]: url
    ...sinCodigo.matchAll(/<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\s]*)>/g), // <url>
  ].map((m) => m[1]);
  for (const url of urls) {
    if (!/^(https:\/\/|mailto:|#|\/(?!\/))/.test(url)) {
      problemas.push(
        `enlace no permitido: ${
          url.slice(0, 60)
        } (solo https://, mailto: o internos)`,
      );
    }
  }
  return problemas;
}

/**
 * Que el fichero exista, no pase del tamaño máximo y su contenido sea del tipo que dice
 * su extensión (un .png que en realidad es otra cosa se rechaza). Los SVG pueden llevar
 * scripts que se ejecutan si alguien abre la imagen directamente: se rechazan los que
 * tienen scripts, manejadores de eventos o contenido incrustado.
 */
export function revisarFichero(
  rutaWeb: string,
  leer: LeerFichero,
  max: number,
): string | null {
  const bytes = leer(rutaWeb);
  if (!bytes) return `no existe el fichero ${rutaWeb.slice(1)}`;
  if (bytes.length > max) {
    return `pesa ${kb(bytes.length)}; el máximo es ${kb(max)}`;
  }
  const ext = rutaWeb.slice(rutaWeb.lastIndexOf(".") + 1).toLowerCase();
  if (!coincideTipo(ext, bytes)) {
    return `el contenido no es un .${ext} válido`;
  }
  if (ext === "svg") {
    const svg = new TextDecoder().decode(bytes);
    const peligro = svg.match(
      /<script|<foreignObject|<!ENTITY|\son[a-z]+\s*=|javascript:/i,
    );
    if (peligro) return `SVG con contenido no permitido (${peligro[0].trim()})`;
  }
  return null;
}

function coincideTipo(ext: string, b: Uint8Array): boolean {
  const ascii = (desde: number, hasta: number) =>
    String.fromCharCode(...b.subarray(desde, hasta));
  switch (ext) {
    case "png":
      return b[0] === 0x89 && ascii(1, 4) === "PNG";
    case "jpg":
    case "jpeg":
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case "webp":
      return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "avif":
      return ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12));
    case "pdf":
      return ascii(0, 5) === "%PDF-";
    case "svg":
      return /<svg[\s>]/.test(new TextDecoder().decode(b.subarray(0, 4096)));
    default:
      return false;
  }
}

function kb(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`;
}
