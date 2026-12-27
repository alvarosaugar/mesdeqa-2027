/**
 * Definición del formulario de alta (fase 2): qué se pregunta, con qué ayuda y qué opciones.
 *
 * Es la fuente de verdad de dos cosas que deben decir lo mismo:
 * - la plantilla del Issue Form (`.github/ISSUE_TEMPLATE/alta.yml`), que se GENERA de aquí
 *   con `deno task issue-form` (un test falla si el fichero no está al día);
 * - el lector de la issue (`lib/issue.ts`), que encuentra cada respuesta por su etiqueta.
 *
 * Las opciones de "Temas" salen de `_data/etiquetas.yml`: al añadir una etiqueta, se
 * regenera la plantilla. Los textos de ayuda siguen la anotación `formato` de los esquemas.
 */
import { stringify } from "@std/yaml";
import type { Etiqueta } from "./tipos.ts";

/** Número de bloques de ponente del Issue Form. El resto, en "Comentarios". */
export const PONENTES_FORMULARIO = 4;

export interface Opcion {
  /** Lo que ve quien rellena (y lo que GitHub escribe en la issue). */
  texto: string;
  /** Lo que se guarda en la solicitud. `""` = "otra, la indico en el campo siguiente". */
  valor: string;
}

export interface Campo {
  /** Id del campo en el formulario (único). */
  id: string;
  tipo: "input" | "textarea" | "dropdown" | "checkboxes";
  /** Etiqueta visible. GitHub la usa de encabezado en la issue: debe ser única. */
  etiqueta: string;
  ayuda?: string;
  ejemplo?: string;
  obligatorio?: boolean;
  opciones?: Opcion[];
  /** Opción preseleccionada (índice), solo dropdown. */
  porDefecto?: number;
}

export interface Texto {
  tipo: "markdown";
  texto: string;
}

export type Elemento = Campo | Texto;

const OTRA = "Otra (indícala en el campo siguiente)";

export const ZONAS: Opcion[] = [
  { texto: "España peninsular y Baleares", valor: "Europe/Madrid" },
  { texto: "Canarias", valor: "Atlantic/Canary" },
  { texto: "Portugal", valor: "Europe/Lisbon" },
  { texto: "México (centro)", valor: "America/Mexico_City" },
  { texto: "Colombia", valor: "America/Bogota" },
  { texto: "Perú", valor: "America/Lima" },
  { texto: "Ecuador", valor: "America/Guayaquil" },
  { texto: "Chile", valor: "America/Santiago" },
  { texto: "Argentina", valor: "America/Argentina/Buenos_Aires" },
  { texto: "Uruguay", valor: "America/Montevideo" },
  { texto: OTRA, valor: "" },
];

export const PAISES: Opcion[] = [
  { texto: "España", valor: "ES" },
  { texto: "Portugal", valor: "PT" },
  { texto: "México", valor: "MX" },
  { texto: "Colombia", valor: "CO" },
  { texto: "Perú", valor: "PE" },
  { texto: "Ecuador", valor: "EC" },
  { texto: "Chile", valor: "CL" },
  { texto: "Argentina", valor: "AR" },
  { texto: "Uruguay", valor: "UY" },
  { texto: OTRA, valor: "" },
];

export const IDIOMAS: Opcion[] = [
  { texto: "Español", valor: "es" },
  { texto: "Inglés", valor: "en" },
  { texto: "Portugués", valor: "pt" },
  { texto: "Catalán", valor: "ca" },
  { texto: "Euskera", valor: "eu" },
  { texto: "Gallego", valor: "gl" },
];

export const MODALIDADES: Opcion[] = [
  { texto: "Online", valor: "remoto" },
  { texto: "Presencial", valor: "presencial" },
  { texto: "Presencial y online", valor: "hibrido" },
];

const AYUDA_ENLACES =
  "Uno por línea, empezando por https://. El tipo (LinkedIn, GitHub, X, Bluesky, Mastodon, YouTube, Meetup, web) se deduce de la dirección.";
const AYUDA_IMAGEN =
  "Arrastra aquí la imagen (jpg, png o webp; máx. 1 MB) o pega su URL https://.";

/** Campos de un perfil (ponente o comunidad). Solo el nombre = ya dada de alta. */
function perfil(
  prefijo: string,
  titulo: string,
  persona: boolean,
  obligatorio = false,
): Elemento[] {
  return [
    {
      tipo: "markdown",
      texto: `## ${titulo}\n\n` +
        (persona
          ? "Si ya dio otra sesión este año, basta con el nombre: se reutilizan sus datos."
          : "Déjalo vacío si la sesión es **a título personal**. Si la comunidad ya envió otra sesión este año, basta con el nombre."),
    },
    {
      id: `${prefijo}-nombre`,
      tipo: "input",
      etiqueta: `${titulo} · Nombre`,
      ayuda: persona ? "Nombre y apellidos." : undefined,
      obligatorio,
    },
    ...(persona
      ? [
        {
          id: `${prefijo}-empresa`,
          tipo: "input",
          etiqueta: `${titulo} · Empresa`,
        } as Campo,
        {
          id: `${prefijo}-rol`,
          tipo: "input",
          etiqueta: `${titulo} · Puesto`,
          ayuda: "Su puesto (p. ej. QA Lead), no el título de la charla.",
        } as Campo,
      ]
      : []),
    {
      id: `${prefijo}-bio`,
      tipo: "textarea",
      etiqueta: `${titulo} · ${persona ? "Bio" : "Descripción"}`,
      ayuda: "Admite **negrita**, listas y enlaces https. Sin HTML.",
    },
    {
      id: `${prefijo}-imagen`,
      tipo: "textarea",
      etiqueta: `${titulo} · ${persona ? "Foto" : "Logo"}`,
      ayuda: persona
        ? `Cuadrada. ${AYUDA_IMAGEN}`
        : AYUDA_IMAGEN.replace("o webp", "webp o svg"),
    },
    {
      id: `${prefijo}-enlaces`,
      tipo: "textarea",
      etiqueta: `${titulo} · Enlaces`,
      ayuda: AYUDA_ENLACES,
      ejemplo: "https://www.linkedin.com/in/…",
    },
  ];
}

export function formularioAlta(etiquetas: Etiqueta[]): Elemento[] {
  const ponentes: Elemento[] = [];
  for (let i = 1; i <= PONENTES_FORMULARIO; i++) {
    ponentes.push(...perfil(`ponente-${i}`, `Ponente ${i}`, true, i === 1));
  }

  return [
    {
      tipo: "markdown",
      texto: "Alta de una sesión del Mes de QA. **Una sesión por issue.**\n\n" +
        "⚠️ **Esta issue es pública.** No pongas emails, teléfonos ni nada que no deba publicarse.\n\n" +
        "Al enviarla se abre un PR con la sesión **oculta**: no sale en la web hasta que la organización lo revisa y se marca como visible.",
    },
    { tipo: "markdown", texto: "## Sesión" },
    {
      id: "titulo",
      tipo: "input",
      etiqueta: "Título",
      obligatorio: true,
    },
    { id: "subtitulo", tipo: "input", etiqueta: "Subtítulo" },
    {
      id: "descripcion",
      tipo: "textarea",
      etiqueta: "Descripción",
      ayuda: "Admite **negrita**, listas y enlaces https. Sin HTML.",
      obligatorio: true,
    },
    {
      id: "fecha",
      tipo: "input",
      etiqueta: "Fecha",
      ayuda: "AAAA-MM-DD o DD/MM/AAAA.",
      ejemplo: "2027-06-10",
      obligatorio: true,
    },
    {
      id: "hora",
      tipo: "input",
      etiqueta: "Hora de inicio",
      ayuda:
        "Hora local del lugar de la sesión (si es online, la de quien organiza), en formato 24 h.",
      ejemplo: "19:00",
      obligatorio: true,
    },
    {
      id: "zona",
      tipo: "dropdown",
      etiqueta: "Zona horaria",
      ayuda: "La del lugar de la sesión (si es online, la de quien organiza).",
      opciones: ZONAS,
      porDefecto: 0,
      obligatorio: true,
    },
    {
      id: "zona-otra",
      tipo: "input",
      etiqueta: "Otra zona horaria",
      ayuda: "Solo si elegiste «Otra». Zona IANA, p. ej. America/Caracas.",
    },
    {
      id: "duracion",
      tipo: "input",
      etiqueta: "Duración (minutos)",
      ejemplo: "60",
    },
    {
      id: "modalidad",
      tipo: "dropdown",
      etiqueta: "Modalidad",
      opciones: MODALIDADES,
      obligatorio: true,
    },
    {
      id: "idioma",
      tipo: "dropdown",
      etiqueta: "Idioma",
      opciones: IDIOMAS,
      porDefecto: 0,
      obligatorio: true,
    },
    {
      tipo: "markdown",
      texto: "## Lugar\n\nSolo si es presencial, o presencial y online.",
    },
    {
      id: "lugar-nombre",
      tipo: "input",
      etiqueta: "Lugar · Nombre",
      ejemplo: "Campus Madrid",
    },
    { id: "lugar-ciudad", tipo: "input", etiqueta: "Lugar · Ciudad" },
    {
      id: "lugar-pais",
      tipo: "dropdown",
      etiqueta: "Lugar · País",
      opciones: PAISES,
    },
    {
      id: "lugar-pais-otro",
      tipo: "input",
      etiqueta: "Lugar · Otro país",
      ayuda: "Solo si elegiste «Otra». Código de 2 letras, p. ej. VE.",
    },
    { id: "lugar-direccion", tipo: "input", etiqueta: "Lugar · Dirección" },
    {
      id: "lugar-url",
      tipo: "input",
      etiqueta: "Lugar · Web o mapa",
      ejemplo: "https://…",
    },
    { tipo: "markdown", texto: "## Enlaces de la sesión" },
    {
      id: "enlace-registro",
      tipo: "input",
      etiqueta: "Enlace de registro",
      ejemplo: "https://…",
    },
    {
      id: "enlace-meetup",
      tipo: "input",
      etiqueta: "Enlace del evento en Meetup",
      ejemplo: "https://www.meetup.com/…",
    },
    {
      id: "enlace-streaming",
      tipo: "input",
      etiqueta: "Enlace de la emisión",
      ejemplo: "https://www.youtube.com/…",
    },
    { tipo: "markdown", texto: "## Temas" },
    {
      id: "temas",
      tipo: "checkboxes",
      etiqueta: "Temas",
      ayuda: "Hasta 5.",
      opciones: etiquetas.map((e) => ({ texto: e.nombre, valor: e.id })),
    },
    {
      id: "temas-otros",
      tipo: "input",
      etiqueta: "Otros temas",
      ayuda:
        "Si falta alguno, escríbelo (separados por comas): la organización decide si se añade.",
    },
    ...ponentes,
    ...perfil("comunidad", "Comunidad", false),
    { tipo: "markdown", texto: "## Algo más" },
    {
      id: "comentarios",
      tipo: "textarea",
      etiqueta: "Comentarios",
      ayuda:
        `Para la organización; no se publica en la web. Si sois más de ${PONENTES_FORMULARIO} ponentes, indica aquí el resto.`,
    },
  ];
}

/** Plantilla del Issue Form (YAML de `.github/ISSUE_TEMPLATE/alta.yml`). */
export function plantillaIssue(etiquetas: Etiqueta[]): string {
  const body = formularioAlta(etiquetas).map((e) => {
    if (e.tipo === "markdown") {
      return { type: "markdown", attributes: { value: e.texto } };
    }
    const attributes: Record<string, unknown> = { label: e.etiqueta };
    if (e.ayuda) attributes.description = e.ayuda;
    if (e.ejemplo) attributes.placeholder = e.ejemplo;
    if (e.tipo === "dropdown") {
      attributes.options = e.opciones!.map((o) => o.texto);
      if (e.porDefecto !== undefined) attributes.default = e.porDefecto;
    }
    if (e.tipo === "checkboxes") {
      attributes.options = e.opciones!.map((o) => ({ label: o.texto }));
    }
    const elemento: Record<string, unknown> = {
      type: e.tipo,
      id: e.id,
      attributes,
    };
    if (e.obligatorio) elemento.validations = { required: true };
    return elemento;
  });

  const plantilla = {
    name: "Alta de sesión",
    description:
      "Da de alta una sesión del Mes de QA (abre un PR para revisión).",
    title: "[Alta] ",
    // `solicitud` solo dice qué es la issue; NO autoriza a procesarla (eso lo decide el
    // workflow según quién la abre o quién pone `aprobar-alta`, que no va aquí).
    labels: ["solicitud"],
    body,
  };

  return "# GENERADO por `deno task issue-form` a partir de lib/formulario.ts y\n" +
    "# _data/etiquetas.yml. No editar a mano: los cambios se pierden al regenerar.\n" +
    stringify(plantilla, { lineWidth: 100 });
}
