/**
 * Canal B (Issue Form): de la issue de alta a la solicitud normalizada (contrato C5).
 *
 * Dos pasos puros, sin red ni ficheros, para probarlos con cuerpos de issue de ejemplo:
 * 1. `leerIssue`: el cuerpo en markdown que escribe GitHub (`### Etiqueta` + respuesta) →
 *    respuestas por id de campo. Las etiquetas salen de la misma definición que genera la
 *    plantilla (`lib/formulario.ts`), así que no se pueden desincronizar.
 * 2. `aSolicitud`: respuestas → solicitud C5. Traduce lo que escribe una persona (opciones
 *    en llano, fechas DD/MM/AAAA, imágenes arrastradas, enlaces sin tipo) a lo que pide el
 *    esquema. Lo que no sabe traducir lo deja tal cual: así el esquema lo rechaza con su
 *    mensaje, y `etiquetaDeRuta` dice en qué pregunta del formulario está el error.
 */
import {
  type Campo,
  type Elemento,
  IDIOMAS,
  MODALIDADES,
  type Opcion,
  PAISES,
  PONENTES_FORMULARIO,
  ZONAS,
} from "./formulario.ts";
import type { TipoEnlace } from "./tipos.ts";

/** Respuesta de un campo: texto, opciones marcadas (checkboxes) o nada. */
export type Respuestas = Map<string, string | string[]>;

/** Lo que GitHub escribe en la issue cuando un campo opcional se deja vacío. */
const SIN_RESPUESTA = "_No response_";

function campos(elementos: Elemento[]): Campo[] {
  return elementos.filter((e): e is Campo => e.tipo !== "markdown");
}

export function leerIssue(cuerpo: string, elementos: Elemento[]): Respuestas {
  const porEtiqueta = new Map(campos(elementos).map((c) => [c.etiqueta, c]));
  const trozos = new Map<Campo, string[]>();
  let actual: Campo | undefined;

  for (const linea of cuerpo.replaceAll("\r\n", "\n").split("\n")) {
    // Solo cuenta como encabezado una etiqueta conocida que aún no ha salido: un "### algo"
    // escrito dentro de una respuesta no corta la sección.
    const m = /^### (.+)$/.exec(linea);
    const campo = m ? porEtiqueta.get(m[1].trim()) : undefined;
    if (campo && !trozos.has(campo)) {
      actual = campo;
      trozos.set(campo, []);
      continue;
    }
    if (actual) trozos.get(actual)!.push(linea);
  }

  const respuestas: Respuestas = new Map();
  for (const [campo, lineas] of trozos) {
    const texto = lineas.join("\n").trim();
    if (!texto || texto === SIN_RESPUESTA) continue;
    if (campo.tipo === "checkboxes") {
      const marcadas = lineas
        .map((l) => /^- \[[xX]\] (.+)$/.exec(l.trim())?.[1].trim())
        .filter((t): t is string => !!t);
      if (marcadas.length) respuestas.set(campo.id, marcadas);
    } else {
      respuestas.set(campo.id, texto);
    }
  }
  return respuestas;
}

export interface SolicitudIssue {
  /** Solicitud C5, sin validar: se valida con `validarEsquema("solicitud", …)`. */
  solicitud: Record<string, unknown>;
  /** Para cada ponente de la solicitud, su número de bloque en el formulario (1..n). */
  bloquesPonentes: number[];
}

export function aSolicitud(r: Respuestas, temas: Opcion[]): SolicitudIssue {
  const texto = (id: string): string | undefined => {
    const v = r.get(id);
    return typeof v === "string" && v ? v : undefined;
  };
  const opcion = (id: string, opciones: Opcion[], otra?: string) => {
    const v = texto(id);
    if (v === undefined) return undefined;
    const o = opciones.find((o) => o.texto === v);
    if (!o) return v; // Desconocida: el esquema dirá qué se esperaba.
    return o.valor || (otra ? texto(otra) : undefined);
  };

  const sesion: Record<string, unknown> = {};
  const poner = (obj: Record<string, unknown>, clave: string, v: unknown) => {
    if (v !== undefined) obj[clave] = v;
  };

  poner(sesion, "titulo", texto("titulo"));
  poner(sesion, "subtitulo", texto("subtitulo"));
  poner(sesion, "descripcion", texto("descripcion"));
  const fecha = texto("fecha"), hora = texto("hora");
  if (fecha || hora) {
    sesion.inicio = `${normalizarFecha(fecha ?? "")}T${
      normalizarHora(hora ?? "")
    }`;
  }
  poner(sesion, "zona", opcion("zona", ZONAS, "zona-otra"));
  const duracion = texto("duracion");
  if (duracion) {
    sesion.duracion = /^\d+$/.test(duracion) ? Number(duracion) : duracion;
  }
  poner(sesion, "modalidad", opcion("modalidad", MODALIDADES));
  poner(sesion, "idioma", opcion("idioma", IDIOMAS));

  const lugar: Record<string, unknown> = {};
  poner(lugar, "nombre", texto("lugar-nombre"));
  poner(lugar, "ciudad", texto("lugar-ciudad"));
  poner(lugar, "pais", opcion("lugar-pais", PAISES, "lugar-pais-otro"));
  poner(lugar, "direccion", texto("lugar-direccion"));
  poner(lugar, "url", texto("lugar-url"));
  if (Object.keys(lugar).length) sesion.lugar = lugar;

  const temasMarcados = r.get("temas");
  if (Array.isArray(temasMarcados)) {
    sesion.etiquetas = temasMarcados.map((t) =>
      temas.find((o) => o.texto === t)?.valor ?? t
    );
  }

  const enlaces = (["registro", "meetup", "streaming"] as const)
    .map((tipo) => ({ tipo, url: texto(`enlace-${tipo}`) }))
    .filter((e) => e.url);
  if (enlaces.length) sesion.enlaces = enlaces;

  const solicitud: Record<string, unknown> = { sesion };

  const ponentes: Record<string, unknown>[] = [];
  const bloquesPonentes: number[] = [];
  for (let i = 1; i <= PONENTES_FORMULARIO; i++) {
    const p = perfil(texto, `ponente-${i}`);
    if (p) {
      ponentes.push(p);
      bloquesPonentes.push(i);
    }
  }
  solicitud.ponentes = ponentes;
  poner(solicitud, "comunidad", perfil(texto, "comunidad"));

  const otros = texto("temas-otros")?.split(",").map((t) => t.trim()).filter(
    Boolean,
  );
  if (otros?.length) solicitud.etiquetas_sugeridas = otros;
  poner(solicitud, "comentarios", texto("comentarios"));

  // Sin `privado`: la issue es pública y el formulario no pide email.
  return { solicitud, bloquesPonentes };
}

/**
 * Un bloque de ponente o de comunidad. Vacío → no hay; solo el nombre → ya dada de alta
 * (`existente`); con más datos → `nueva` (si falta bio o imagen, lo dirá el esquema).
 */
function perfil(
  texto: (id: string) => string | undefined,
  prefijo: string,
): Record<string, unknown> | undefined {
  const v = (campo: string) => texto(`${prefijo}-${campo}`);
  const datos = ["empresa", "rol", "bio", "imagen", "enlaces"];
  const nombre = v("nombre");
  if (!nombre && datos.every((c) => !v(c))) return undefined;
  if (nombre && datos.every((c) => !v(c))) return { tipo: "existente", nombre };

  const p: Record<string, unknown> = { tipo: "nueva" };
  if (nombre) p.nombre = nombre;
  for (const c of ["empresa", "rol", "bio"]) if (v(c)) p[c] = v(c);
  const imagen = v("imagen");
  if (imagen) p.imagen = urlDeImagen(imagen);
  const enlaces = v("enlaces");
  if (enlaces) p.enlaces = enlacesDeTexto(enlaces);
  return p;
}

/** `2027-6-1` o `01/06/2027` → `2027-06-01`. Si no lo reconoce, lo deja igual. */
export function normalizarFecha(t: string): string {
  const s = t.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return s;
}

/** `19:00`, `19.00`, `19h`, `9:30` → `HH:MM`. Si no lo reconoce, lo deja igual. */
export function normalizarHora(t: string): string {
  const s = t.trim();
  const m = /^(\d{1,2})(?:[:.h](\d{2}))?\s*h?$/i.exec(s);
  if (m) return `${m[1].padStart(2, "0")}:${m[2] ?? "00"}`;
  return s;
}

/**
 * Al arrastrar una imagen, GitHub escribe `![nombre](https://…)` o `<img … src="https://…">`;
 * también vale una URL pegada. Si no hay URL https, devuelve el texto (lo rechaza el esquema).
 */
export function urlDeImagen(t: string): string {
  const m = /!\[[^\]]*\]\((https:\/\/[^)\s]+)\)/.exec(t) ??
    /src="(https:\/\/[^"]+)"/.exec(t) ??
    /(https:\/\/\S+)/.exec(t);
  return m ? m[1] : t.trim();
}

/** Un enlace por línea; el tipo se deduce de la dirección. */
export function enlacesDeTexto(t: string): { tipo: TipoEnlace; url: string }[] {
  return t.split("\n").map((l) => l.trim()).filter(Boolean).map((linea) => {
    // Admite "LinkedIn: https://…" o "- https://…": se queda con la URL.
    const url = /((?:https?:\/\/|mailto:)\S+)/.exec(linea)?.[1] ?? linea;
    return { tipo: tipoDeEnlace(url), url };
  });
}

export function tipoDeEnlace(url: string): TipoEnlace {
  if (url.startsWith("mailto:")) return "email";
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "otro";
  }
  const host = u.hostname.replace(/^www\./, "");
  const es = (...dominios: string[]) =>
    dominios.some((d) => host === d || host.endsWith(`.${d}`));
  if (es("linkedin.com")) return "linkedin";
  if (es("x.com", "twitter.com")) return "x";
  if (es("github.com")) return "github";
  if (es("youtube.com", "youtu.be")) return "youtube";
  if (es("bsky.app")) return "bluesky";
  if (es("meetup.com")) return "meetup";
  // Mastodon no tiene un dominio: cada instancia es uno. Las cuentas son /@usuario.
  if (host.includes("mastodon") || /^\/@[^/]+\/?$/.test(u.pathname)) {
    return "mastodon";
  }
  return "web";
}

/**
 * Traduce la ruta de un error de esquema (`ponentes[1].bio`) a la pregunta del formulario
 * ("Ponente 2 · Bio"), para que el comentario en la issue diga dónde corregir.
 */
export function etiquetaDeRuta(
  ruta: string,
  elementos: Elemento[],
  bloquesPonentes: number[],
): string {
  const porId = new Map(campos(elementos).map((c) => [c.id, c.etiqueta]));
  const de = (...ids: string[]) =>
    ids.map((id) => porId.get(id)).filter(Boolean).join(" / ");

  const [cabeza, ...resto] = ruta.split(".");
  const campo = resto[0]?.replace(/\[\d+\]$/, "");

  let m = /^ponentes\[(\d+)\]$/.exec(cabeza);
  if (m) {
    const bloque = bloquesPonentes[Number(m[1])] ?? Number(m[1]) + 1;
    return de(`ponente-${bloque}-${campo ?? "nombre"}`) || ruta;
  }
  if (cabeza === "comunidad") {
    return de(`comunidad-${campo ?? "nombre"}`) || ruta;
  }
  if (cabeza === "etiquetas_sugeridas") return de("temas-otros");
  if (cabeza === "comentarios") return de("comentarios");
  if (cabeza === "ponentes") return de("ponente-1-nombre");
  if (cabeza !== "sesion" || !campo) return ruta;

  m = /^enlaces\[(\d+)\]$/.exec(resto[0]);
  if (m || campo === "enlaces") return "Enlaces de la sesión";
  if (campo === "lugar") {
    const sub = resto[1];
    if (sub === "pais") return de("lugar-pais", "lugar-pais-otro");
    return (sub && de(`lugar-${sub}`)) || "Lugar";
  }
  const sesion: Record<string, string[]> = {
    inicio: ["fecha", "hora"],
    zona: ["zona", "zona-otra"],
    etiquetas: ["temas"],
  };
  return de(...(sesion[campo] ?? [campo])) || ruta;
}
