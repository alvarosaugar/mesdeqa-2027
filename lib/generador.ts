/**
 * Generador (contratos C2 y C6): de los datos de la edición a los bloques de TOP.
 *
 * La página base (block_pages/index.yml) tiene los bloques fijos y marca con `datos:` los
 * que se rellenan aquí:
 *   - `type: calendar`, `datos: sesiones`    → días y eventos (obligatorio)
 *   - `type: speakers`, `datos: personas`    → ponentes (obligatorio; debe ser el primer
 *     bloque `speakers`, porque el calendario de TOP solo busca ponentes en ese)
 *   - `type: speakers`, `datos: comunidades` → comunidades (opcional)
 *
 * Solo entra lo visible. Mientras TOP no tenga los campos nuevos (fase 4), lo que no tiene
 * hueco propio se degrada: modalidad en `label`, comunidades en `subtitle`, y lugar,
 * enlaces, media, material y etiquetas como markdown al final de la descripción.
 *
 * Es una función pura: los datos ya validados entran y los bloques salen. Lume solo la
 * llama (lib/plugin.ts) y `deno task generate` la imprime.
 */
import type {
  Enlace,
  Etiqueta,
  Material,
  Media,
  Perfil,
  Sesion,
  TipoEnlace,
} from "./tipos.ts";
import { escaparHtml, escaparMarkdown, neutralizarHtml } from "./texto.ts";

export interface Datos {
  sesiones: Sesion[];
  personas: Perfil[];
  comunidades: Perfil[];
  etiquetas: Etiqueta[];
}

// deno-lint-ignore no-explicit-any
export type Bloque = Record<string, any>;

/** Manifiesto de lo que debe verse (C6): lo recorren las comprobaciones de fase 5. */
export interface Manifiesto {
  generado: string;
  sesiones: {
    id: string;
    ancla: string;
    titulo: string;
    inicio: string;
    zona: string;
    inicioUtc: string;
    finUtc?: string;
    celebrada: boolean;
    ponentes: { id: string; nombre: string }[];
    comunidades: { id: string; nombre: string }[];
    enlaces: string[];
  }[];
  etiquetas: string[];
}

export interface Resultado {
  /** La página completa: bloques fijos + generados. */
  blocks: Bloque[];
  /** Solo los generados, en orden (para `deno task generate`). */
  generados: Bloque[];
  manifiesto: Manifiesto;
}

/** Icono de Phosphor (2.1.1, la versión que trae TOP) para cada tipo de enlace. */
export const ICONOS: Record<TipoEnlace, string> = {
  registro: "calendar-check",
  meetup: "users-three", // Phosphor 2.1.1 no tiene meetup-logo
  streaming: "broadcast",
  web: "browser",
  linkedin: "linkedin-logo",
  x: "x-logo",
  github: "github-logo",
  youtube: "youtube-logo",
  mastodon: "mastodon-logo",
  bluesky: "butterfly", // ni bluesky-logo; la mariposa es su símbolo
  email: "envelope",
  otro: "link",
};

const TEXTO_ENLACE: Record<TipoEnlace, string> = {
  registro: "Registro",
  meetup: "Meetup",
  streaming: "Streaming",
  web: "Web",
  linkedin: "LinkedIn",
  x: "X",
  github: "GitHub",
  youtube: "YouTube",
  mastodon: "Mastodon",
  bluesky: "Bluesky",
  email: "Email",
  otro: "Enlace",
};

const MODALIDAD = {
  presencial: "Presencial",
  remoto: "Remoto",
  hibrido: "Híbrido",
};
const MEDIA: Record<Media["tipo"], string> = {
  video: "Vídeo",
  blog: "Blog",
  podcast: "Podcast",
  otro: "Enlace",
};
const MATERIAL: Record<Material["tipo"], string> = {
  slides: "Slides",
  foto: "Foto",
  captura: "Captura",
};

const orden = new Intl.Collator("es", { sensitivity: "base" });
const lista = new Intl.ListFormat("es", { type: "conjunction" });

export function construir(
  datos: Datos,
  base: Bloque[],
  ahora: Temporal.Instant,
): Resultado {
  const marcados = comprobarBase(base);

  const personas = new Map(datos.personas.map((p) => [p.id, p]));
  const comunidades = new Map(datos.comunidades.map((c) => [c.id, c]));
  const nombreEtiqueta = new Map(datos.etiquetas.map((e) => [e.id, e.nombre]));

  // Solo lo visible; personas y comunidades, además, solo si tienen alguna sesión visible.
  const sesiones = datos.sesiones
    .filter((s) => s.visible)
    .map((s) => ({ s, cuando: momentos(s) }))
    // Días por fecha local; dentro del día, por el instante real (una sesión a las 18:30
    // en México empieza después que una a las 19:00 en Madrid del mismo día).
    .sort((a, b) =>
      Temporal.PlainDate.compare(a.cuando.fecha, b.cuando.fecha) ||
      Temporal.Instant.compare(a.cuando.inicio, b.cuando.inicio) ||
      a.s.id.localeCompare(b.s.id)
    );

  const conSesion = (ids: (s: Sesion) => string[] | undefined) =>
    new Set(sesiones.flatMap(({ s }) => ids(s) ?? []));
  const personasVisibles = conSesion((s) => s.ponentes);
  const comunidadesVisibles = conSesion((s) => s.comunidades);

  const verPersonas = datos.personas
    .filter((p) => p.visible && personasVisibles.has(p.id))
    .sort((a, b) => orden.compare(a.nombre, b.nombre));
  const verComunidades = datos.comunidades
    .filter((c) => c.visible && comunidadesVisibles.has(c.id))
    .sort((a, b) => orden.compare(a.nombre, b.nombre));

  // Días del calendario.
  const days: Bloque[] = [];
  for (const { s, cuando } of sesiones) {
    const titulo = tituloDia(cuando.fecha);
    let dia = days.at(-1);
    if (!dia || dia.title !== titulo) {
      days.push(dia = { title: titulo, events: [] });
    }

    const organizan = (s.comunidades ?? []).map((id) =>
      comunidades.get(id)!.nombre
    );
    dia.events.push({
      id: s.id,
      time: escaparHtml(hora(s, cuando)),
      title: escaparHtml(s.titulo),
      label: escaparHtml(etiquetaSesion(s)),
      subtitle: escaparHtml(
        [
          s.subtitulo,
          organizan.length ? `Organiza: ${lista.format(organizan)}` : undefined,
        ]
          .filter(Boolean)
          .join(" · "),
      ),
      description: descripcion(s, nombreEtiqueta),
      speakers: s.ponentes.filter((id) => personas.get(id)?.visible),
    });
  }

  const blocks = base.map((bloque) => {
    if (!bloque.datos) return bloque;
    const { datos: tipo, ...resto } = bloque;
    if (tipo === "sesiones") return { ...resto, days };
    if (tipo === "personas") {
      return { ...resto, speakers: verPersonas.map(perfil) };
    }
    return { ...resto, speakers: verComunidades.map(perfil) };
  });
  // Sin comunidades visibles, el bloque "Organizan" sobra (TOP lo pintaría vacío).
  const final = blocks.filter((b, i) =>
    !(marcados[i] === "comunidades" && b.speakers.length === 0)
  );

  return {
    blocks: final,
    generados: final.filter((b) => !base.includes(b)),
    manifiesto: {
      generado: ahora.toString(),
      sesiones: sesiones.map(({ s, cuando }) => ({
        id: s.id,
        ancla: `#${s.id}`,
        titulo: s.titulo,
        inicio: s.inicio,
        zona: s.zona,
        inicioUtc: cuando.inicio.toString(),
        finUtc: cuando.fin?.toString(),
        celebrada:
          Temporal.Instant.compare(cuando.fin ?? cuando.inicio, ahora) < 0,
        ponentes: s.ponentes.map((id) => ({
          id,
          nombre: personas.get(id)!.nombre,
        })),
        comunidades: (s.comunidades ?? []).map((id) => ({
          id,
          nombre: comunidades.get(id)!.nombre,
        })),
        enlaces: (s.enlaces ?? []).map((e) => e.url),
      })),
      etiquetas: [...new Set(sesiones.flatMap(({ s }) => s.etiquetas ?? []))]
        .sort(),
    },
  };
}

/**
 * La página base debe marcar exactamente un calendario de sesiones y un bloque de personas
 * que sea el primer `speakers` (si no, el calendario no encontraría a los ponentes).
 * Devuelve, por posición, qué datos lleva cada bloque.
 */
function comprobarBase(base: Bloque[]): (string | undefined)[] {
  const marcados = base.map((b) => b.datos as string | undefined);
  const esperado: Record<string, string> = {
    sesiones: "calendar",
    personas: "speakers",
    comunidades: "speakers",
  };
  base.forEach((b, i) => {
    if (b.datos === undefined) return;
    if (!(b.datos in esperado)) {
      throw new Error(
        `block_pages/index.yml: bloque ${i}: datos: "${b.datos}" no existe`,
      );
    }
    if (b.type !== esperado[b.datos]) {
      throw new Error(
        `block_pages/index.yml: bloque ${i}: datos: ${b.datos} va en un bloque ${
          esperado[b.datos]
        }, no ${b.type}`,
      );
    }
  });
  for (const tipo of ["sesiones", "personas", "comunidades"]) {
    const n = marcados.filter((m) => m === tipo).length;
    if (n > 1 || (n === 0 && tipo !== "comunidades")) {
      throw new Error(
        `block_pages/index.yml: tiene que haber ${
          tipo === "comunidades" ? "como mucho" : "exactamente"
        } un bloque con datos: ${tipo} (hay ${n})`,
      );
    }
  }
  const primerSpeakers = base.findIndex((b) => b.type === "speakers");
  if (marcados[primerSpeakers] !== "personas") {
    throw new Error(
      "block_pages/index.yml: el bloque con datos: personas debe ser el primer bloque speakers (el calendario de TOP busca los ponentes en ese)",
    );
  }
  return marcados;
}

interface Momentos {
  fecha: Temporal.PlainDate;
  local: Temporal.ZonedDateTime;
  inicio: Temporal.Instant;
  fin?: Temporal.Instant;
}

function momentos(s: Sesion): Momentos {
  // validate ya garantiza que la hora existe en esa zona; "reject" por si se llama sin él.
  const local = Temporal.PlainDateTime.from(s.inicio).toZonedDateTime(s.zona, {
    disambiguation: "reject",
  });
  return {
    fecha: local.toPlainDate(),
    local,
    inicio: local.toInstant(),
    fin: s.duracion
      ? local.add({ minutes: s.duracion }).toInstant()
      : undefined,
  };
}

/** "Jueves, 10 de junio": la fecha local de la sesión (sin año: la edición dura un mes). */
const formatoDia = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
  // La fecha ya es la local del lugar: formatearla en UTC evita que la zona de la
  // máquina que construye la mueva de día.
  timeZone: "UTC",
});

export function tituloDia(fecha: Temporal.PlainDate): string {
  const texto = formatoDia.format(
    new Date(Date.UTC(fecha.year, fecha.month - 1, fecha.day)),
  );
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/**
 * "19:00–20:30 (UTC+2)": hora local del lugar y su desfase ESE día (con horario de verano).
 * La hora en la zona del visitante la añadirá TOP con JS (fase 4).
 */
export function hora(s: Sesion, { local }: Pick<Momentos, "local">): string {
  const hhmm = (z: Temporal.ZonedDateTime) =>
    `${String(z.hour).padStart(2, "0")}:${String(z.minute).padStart(2, "0")}`;
  const fin = s.duracion ? `–${hhmm(local.add({ minutes: s.duracion }))}` : "";
  return `${hhmm(local)}${fin} (${desfase(local.offset)})`;
}

/** "+02:00" → "UTC+2"; "+05:30" → "UTC+5:30"; "+00:00" → "UTC". */
export function desfase(offset: string): string {
  const [, signo, hh, mm] = offset.match(/^([+-])(\d{2}):(\d{2})/)!;
  if (hh === "00" && mm === "00") return "UTC";
  return `UTC${signo}${Number(hh)}${mm === "00" ? "" : `:${mm}`}`;
}

/** Badge de TOP: modalidad, ciudad si es presencial o híbrida, e idioma si no es español. */
function etiquetaSesion(s: Sesion): string {
  return [
    MODALIDAD[s.modalidad],
    s.modalidad !== "remoto" ? s.lugar?.ciudad : undefined,
    s.idioma === "es" ? undefined : s.idioma.toUpperCase(),
  ].filter(Boolean).join(" · ");
}

/** La descripción y, debajo, lo que TOP aún no tiene dónde pintar (fase 4). */
function descripcion(s: Sesion, etiquetas: Map<string, string>): string {
  const partes = [neutralizarHtml(s.descripcion.trim())];

  if (s.lugar && s.modalidad !== "remoto") {
    const l = s.lugar;
    const nombre = l.url
      ? enlaceMd(l.nombre, l.url)
      : escaparMarkdown(l.nombre);
    const resto = [l.direccion, l.ciudad].filter(Boolean).map((t) =>
      escaparMarkdown(t!)
    );
    partes.push(`**Lugar:** ${[nombre, ...resto].join(", ")}`);
  }
  if (s.enlaces?.length) {
    partes.push(s.enlaces.map((e) => `- ${enlace(e)}`).join("\n"));
  }
  if (s.media?.length) {
    partes.push(
      "**Después de la sesión:**\n\n" +
        s.media.map((m) => `- ${enlaceMd(m.titulo ?? MEDIA[m.tipo], m.url)}`)
          .join("\n"),
    );
  }
  if (s.material?.length) {
    partes.push(
      "**Material:**\n\n" +
        s.material.map((m) =>
          `- ${enlaceMd(m.titulo ?? MATERIAL[m.tipo], (m.url ?? m.fichero)!)}`
        )
          .join("\n"),
    );
  }
  if (s.etiquetas?.length) {
    partes.push(
      `*${
        s.etiquetas.map((id) => escaparMarkdown(etiquetas.get(id) ?? id)).join(
          " · ",
        )
      }*`,
    );
  }
  return partes.join("\n\n");
}

function enlace(e: Enlace): string {
  return enlaceMd(e.texto ?? TEXTO_ENLACE[e.tipo], e.url);
}

/** `[texto](<url>)`: el texto escapado y la URL entre `<>` (admite paréntesis). */
function enlaceMd(texto: string, url: string): string {
  const destino = url.replace(/[<>\s]/g, encodeURIComponent);
  return `[${escaparMarkdown(texto)}](<${destino}>)`;
}

/** Persona o comunidad en el formato del bloque `speakers` de TOP. */
function perfil(p: Perfil): Bloque {
  return {
    id: p.id,
    name: escaparHtml(p.nombre),
    // Sin valor, sin clave (no `undefined`): así lo espera TOP y se puede volcar a YAML.
    ...(p.empresa ? { company: escaparHtml(p.empresa) } : {}),
    ...(p.rol ? { role: escaparHtml(p.rol) } : {}),
    bio: neutralizarHtml(p.bio.trim()),
    image: escaparHtml(p.imagen),
    links: (p.enlaces ?? []).map((e) => ({
      icon: ICONOS[e.tipo],
      url: escaparHtml(e.url),
    })),
  };
}
