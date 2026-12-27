/**
 * Tests del canal B (Issue Form): plantilla generada, lectura de la issue y traducción a la
 * solicitud C5 (lib/formulario.ts, lib/issue.ts).
 */
import { assert, assertEquals } from "@std/assert";
import { parse } from "@std/yaml";
import { ETIQUETAS } from "../lib/datos.ts";
import { validarEsquema } from "../lib/esquema.ts";
import {
  type Campo,
  formularioAlta,
  plantillaIssue,
  PONENTES_FORMULARIO,
} from "../lib/formulario.ts";
import {
  aSolicitud,
  enlacesDeTexto,
  etiquetaDeRuta,
  leerIssue,
  normalizarFecha,
  normalizarHora,
  tipoDeEnlace,
  urlDeImagen,
} from "../lib/issue.ts";
import type { Etiqueta } from "../lib/tipos.ts";

const etiquetas = parse(await Deno.readTextFile(ETIQUETAS)) as Etiqueta[];
const elementos = formularioAlta(etiquetas);
const campos = elementos.filter((e): e is Campo => e.tipo !== "markdown");
const temas = etiquetas.map((e) => ({ texto: e.nombre, valor: e.id }));

/** Cuerpo de issue tal como lo escribe GitHub a partir de las respuestas del formulario. */
function cuerpoIssue(r: Record<string, string | string[]>): string {
  return campos.map((c) => {
    let valor: string;
    if (c.tipo === "checkboxes") {
      const marcadas = (r[c.id] as string[] | undefined) ?? [];
      valor = c.opciones!.map((o) =>
        `- [${marcadas.includes(o.texto) ? "X" : " "}] ${o.texto}`
      ).join("\n");
    } else {
      valor = (r[c.id] as string | undefined) || "_No response_";
    }
    return `### ${c.etiqueta}\n\n${valor}`;
  }).join("\n\n");
}

const respuestasCompletas = (): Record<string, string | string[]> => ({
  titulo: "Mesa redonda de IA en testing",
  descripcion: "Debate sobre **IA**.\n\n### Quién viene\n\nGente.",
  fecha: "28/05/2027",
  hora: "18.30",
  zona: "México (centro)",
  duracion: "90",
  modalidad: "Presencial y online",
  idioma: "Español",
  "lugar-nombre": "Campus",
  "lugar-ciudad": "CDMX",
  "lugar-pais": "México",
  "enlace-registro": "https://www.meetup.com/qa-mx/events/1",
  temas: ["IA", "Automatización"],
  "temas-otros": "Testing de datos, LLMs",
  "ponente-1-nombre": "Ana García",
  "ponente-1-rol": "QA Lead",
  "ponente-1-bio": "Lleva 10 años probando cosas.",
  "ponente-1-imagen":
    '<img width="400" alt="ana" src="https://github.com/user-attachments/assets/1a2b">',
  "ponente-1-enlaces":
    "https://www.linkedin.com/in/ana\nGitHub: https://github.com/ana",
  // Bloque 2 vacío: el ponente siguiente es el bloque 3.
  "ponente-3-nombre": "Luis Pérez",
  "comunidad-nombre": "QA México",
  "comunidad-bio": "Comunidad de testing.",
  "comunidad-imagen":
    "![logo](https://github.com/user-attachments/assets/3c4d)",
  comentarios: "Somos 6: faltan Eva, Marta y Juan.",
});

Deno.test("plantilla: el fichero está al día con el formulario y las etiquetas", async () => {
  const fichero = await Deno.readTextFile(".github/ISSUE_TEMPLATE/alta.yml");
  assert(
    fichero === plantillaIssue(etiquetas),
    "alta.yml desfasado: ejecuta deno task issue-form",
  );
});

Deno.test("plantilla: ids y etiquetas únicos, temas de etiquetas.yml", () => {
  const ids = campos.map((c) => c.id);
  assertEquals(new Set(ids).size, ids.length);
  const etiquetasCampos = campos.map((c) => c.etiqueta);
  assertEquals(new Set(etiquetasCampos).size, etiquetasCampos.length);
  const opciones = campos.find((c) => c.id === "temas")!.opciones!;
  assertEquals(opciones.map((o) => o.valor), etiquetas.map((e) => e.id));
  // Nunca se pide el email: la issue es pública.
  assert(!campos.some((c) => /email|correo/i.test(c.etiqueta)));
});

Deno.test("plantilla: la label que autoriza no se autoaplica", () => {
  const p = parse(plantillaIssue(etiquetas)) as { labels: string[] };
  assertEquals(p.labels, ["solicitud"]);
});

Deno.test("issue literal de GitHub (formato real, escrito a mano)", () => {
  const cuerpo = [
    "### Título",
    "",
    "Performance moderno",
    "",
    "### Subtítulo",
    "",
    "_No response_",
    "",
    "### Temas",
    "",
    "- [X] Performance",
    "- [ ] IA",
    "- [x] APIs",
    "",
    "### Ponente 1 · Nombre",
    "",
    "Ana García",
  ].join("\r\n");
  const r = leerIssue(cuerpo, elementos);
  assertEquals(r.get("titulo"), "Performance moderno");
  assertEquals(r.has("subtitulo"), false);
  assertEquals(r.get("temas"), ["Performance", "APIs"]);
  assertEquals(r.get("ponente-1-nombre"), "Ana García");
});

Deno.test("issue completa → solicitud C5 válida", () => {
  const r = leerIssue(cuerpoIssue(respuestasCompletas()), elementos);
  // Un "### " dentro de la descripción no corta la sección.
  assertEquals(
    r.get("descripcion"),
    "Debate sobre **IA**.\n\n### Quién viene\n\nGente.",
  );

  const { solicitud, bloquesPonentes } = aSolicitud(r, temas);
  assertEquals(validarEsquema("solicitud", solicitud), []);
  assertEquals(bloquesPonentes, [1, 3]);
  assertEquals(solicitud, {
    sesion: {
      titulo: "Mesa redonda de IA en testing",
      descripcion: "Debate sobre **IA**.\n\n### Quién viene\n\nGente.",
      inicio: "2027-05-28T18:30",
      zona: "America/Mexico_City",
      duracion: 90,
      modalidad: "hibrido",
      idioma: "es",
      lugar: { nombre: "Campus", ciudad: "CDMX", pais: "MX" },
      etiquetas: ["automatizacion", "ia"], // en el orden del formulario
      enlaces: [{
        tipo: "registro",
        url: "https://www.meetup.com/qa-mx/events/1",
      }],
    },
    ponentes: [
      {
        tipo: "nueva",
        nombre: "Ana García",
        rol: "QA Lead",
        bio: "Lleva 10 años probando cosas.",
        imagen: "https://github.com/user-attachments/assets/1a2b",
        enlaces: [
          { tipo: "linkedin", url: "https://www.linkedin.com/in/ana" },
          { tipo: "github", url: "https://github.com/ana" },
        ],
      },
      { tipo: "existente", nombre: "Luis Pérez" },
    ],
    comunidad: {
      tipo: "nueva",
      nombre: "QA México",
      bio: "Comunidad de testing.",
      imagen: "https://github.com/user-attachments/assets/3c4d",
    },
    etiquetas_sugeridas: ["Testing de datos", "LLMs"],
    comentarios: "Somos 6: faltan Eva, Marta y Juan.",
  });
});

Deno.test("issue mínima: online, a título personal, ponente ya registrado", () => {
  const r = leerIssue(
    cuerpoIssue({
      titulo: "Charla",
      descripcion: "Texto.",
      fecha: "2027-6-3",
      hora: "19h",
      zona: "España peninsular y Baleares",
      modalidad: "Online",
      idioma: "Inglés",
      "ponente-1-nombre": "Ana García",
    }),
    elementos,
  );
  const { solicitud } = aSolicitud(r, temas);
  assertEquals(validarEsquema("solicitud", solicitud), []);
  assertEquals(solicitud, {
    sesion: {
      titulo: "Charla",
      descripcion: "Texto.",
      inicio: "2027-06-03T19:00",
      zona: "Europe/Madrid",
      modalidad: "remoto",
      idioma: "en",
    },
    ponentes: [{ tipo: "existente", nombre: "Ana García" }],
  });
});

Deno.test("opción «Otra» usa el campo siguiente", () => {
  const r = leerIssue(
    cuerpoIssue({
      ...respuestasCompletas(),
      zona: "Otra (indícala en el campo siguiente)",
      "zona-otra": "America/Caracas",
      "lugar-pais": "Otra (indícala en el campo siguiente)",
      "lugar-pais-otro": "VE",
    }),
    elementos,
  );
  const sesion = aSolicitud(r, temas).solicitud.sesion as Record<
    string,
    unknown
  >;
  assertEquals(sesion.zona, "America/Caracas");
  assertEquals((sesion.lugar as Record<string, unknown>).pais, "VE");
});

Deno.test("errores: se señalan con la pregunta del formulario", async (t) => {
  const casos: [string, Record<string, string | string[]>, string[]][] = [
    ["fecha que no se entiende", { fecha: "el 10 de junio" }, [
      "Fecha / Hora de inicio",
    ]],
    ["presencial sin lugar", {
      "lugar-nombre": "",
      "lugar-ciudad": "",
      "lugar-pais": "",
    }, ["Lugar"]],
    ["lugar sin ciudad", { "lugar-ciudad": "" }, ["Lugar · Ciudad"]],
    ["ponente nuevo sin foto (bloque 1)", { "ponente-1-imagen": "" }, [
      "Ponente 1 · Foto",
    ]],
    ["ponente del bloque 3 con bio pero sin foto", {
      "ponente-3-bio": "Bio.",
    }, ["Ponente 3 · Foto"]],
    ["enlace con http", { "ponente-1-enlaces": "http://ana.dev" }, [
      "Ponente 1 · Enlaces",
    ]],
    ["registro con http", { "enlace-registro": "http://x.org" }, [
      "Enlaces de la sesión",
    ]],
    ["logo sin URL", { "comunidad-imagen": "lo mando por email" }, [
      "Comunidad · Logo",
    ]],
    ["duración con texto", { duracion: "una hora" }, ["Duración (minutos)"]],
    ["«Otra» zona sin rellenar", {
      zona: "Otra (indícala en el campo siguiente)",
    }, ["Zona horaria / Otra zona horaria"]],
    ["más de 5 temas", {
      temas: etiquetas.slice(0, 6).map((e) => e.nombre),
    }, ["Temas"]],
  ];
  for (const [nombre, cambios, esperado] of casos) {
    await t.step(nombre, () => {
      const r = leerIssue(
        cuerpoIssue({ ...respuestasCompletas(), ...cambios }),
        elementos,
      );
      const { solicitud, bloquesPonentes } = aSolicitud(r, temas);
      const donde = validarEsquema("solicitud", solicitud).map((e) =>
        etiquetaDeRuta(e.ruta, elementos, bloquesPonentes)
      );
      assertEquals([...new Set(donde)].sort(), esperado);
    });
  }
});

Deno.test("hay tantos bloques de ponente como dice PONENTES_FORMULARIO", () => {
  const bloques = campos.filter((c) => /^ponente-\d+-nombre$/.test(c.id));
  assertEquals(bloques.length, PONENTES_FORMULARIO);
});

Deno.test("normalizar fecha y hora", () => {
  assertEquals(normalizarFecha("2027-6-3"), "2027-06-03");
  assertEquals(normalizarFecha("03/06/2027"), "2027-06-03");
  assertEquals(normalizarFecha("3-6-2027"), "2027-06-03");
  assertEquals(normalizarFecha("junio"), "junio");
  assertEquals(normalizarHora("19:00"), "19:00");
  assertEquals(normalizarHora("9.30"), "09:30");
  assertEquals(normalizarHora("19h"), "19:00");
  assertEquals(normalizarHora("19 h"), "19:00");
  assertEquals(normalizarHora("7 de la tarde"), "7 de la tarde");
});

Deno.test("imagen: arrastrada, en HTML o pegada", () => {
  assertEquals(urlDeImagen("![a](https://x.org/a.png)"), "https://x.org/a.png");
  assertEquals(
    urlDeImagen('<img src="https://x.org/a.png" />'),
    "https://x.org/a.png",
  );
  assertEquals(urlDeImagen("https://x.org/a.png"), "https://x.org/a.png");
  assertEquals(urlDeImagen("http://x.org/a.png"), "http://x.org/a.png");
});

Deno.test("tipo de enlace deducido de la dirección", () => {
  const casos: [string, string][] = [
    ["https://www.linkedin.com/in/ana", "linkedin"],
    ["https://es.linkedin.com/in/ana", "linkedin"],
    ["https://twitter.com/ana", "x"],
    ["https://x.com/ana", "x"],
    ["https://github.com/ana", "github"],
    ["https://youtu.be/abc", "youtube"],
    ["https://bsky.app/profile/ana.bsky.social", "bluesky"],
    ["https://www.meetup.com/madrid-qa", "meetup"],
    ["https://mastodon.social/@ana", "mastodon"],
    ["https://hachyderm.io/@ana", "mastodon"],
    ["https://ana.dev", "web"],
    ["https://notlinkedin.com/ana", "web"],
    ["mailto:ana@x.org", "email"],
    ["no es una url", "otro"],
  ];
  for (const [url, tipo] of casos) assertEquals(tipoDeEnlace(url), tipo, url);
  assertEquals(
    enlacesDeTexto("- https://ana.dev\n\nLinkedIn: https://linkedin.com/in/a"),
    [
      { tipo: "web", url: "https://ana.dev" },
      { tipo: "linkedin", url: "https://linkedin.com/in/a" },
    ],
  );
});
