/**
 * Tests de los JSON Schema de C1 (lib/esquema.ts).
 *
 * Cada caso parte de un fichero válido, le aplica un cambio y comprueba EXACTAMENTE en qué
 * campos falla: si aparece un error de más (ruido para quien corrige) o deja de salir uno
 * (regla rota), el test lo detecta.
 */
import { assertEquals, assertInstanceOf } from "@std/assert";
import { parse } from "@std/yaml";
import { type Tipo, validarEsquema } from "../lib/esquema.ts";

type Datos = Record<string, unknown>;

const sesionMinima = (): Datos => ({
  id: "performance-moderno",
  visible: false,
  inicio: "2027-06-10T19:00",
  zona: "Europe/Madrid",
  titulo: "Performance moderno",
  descripcion: "Una charla sobre **performance**.",
  modalidad: "remoto",
  idioma: "es",
  ponentes: ["ana-garcia"],
});

const sesionCompleta = (): Datos => ({
  ...sesionMinima(),
  duracion: 90,
  subtitulo: "Herramientas y métricas",
  modalidad: "hibrido",
  idioma: "pt-BR",
  lugar: {
    nombre: "Campus Tecnológico",
    ciudad: "Madrid",
    pais: "ES",
    direccion: "Calle Falsa 123",
    url: "https://maps.example.org/campus",
  },
  etiquetas: ["performance", "automatizacion"],
  enlaces: [
    {
      tipo: "registro",
      url: "https://www.meetup.com/x/events/1",
      texto: "Apúntate",
    },
    { tipo: "streaming", url: "https://youtube.com/live/abc" },
  ],
  media: [
    { tipo: "video", url: "https://youtube.com/watch?v=abc" },
    {
      tipo: "podcast",
      url: "https://podcast.example.org/ep1",
      titulo: "Episodio 1",
    },
  ],
  material: [
    { tipo: "slides", url: "https://speakerdeck.com/x/y" },
    {
      tipo: "foto",
      fichero: "/files/material/performance-moderno/foto-1.webp",
    },
  ],
  ponentes: ["ana-garcia", "luis-perez"],
  comunidades: ["madrid-qa"],
});

const persona = (): Datos => ({
  id: "ana-garcia",
  visible: true,
  nombre: "Ana García",
  empresa: "ACME",
  rol: "QA Lead",
  bio: "Lleva 10 años probando cosas.",
  imagen: "/files/personas/ana-garcia.webp",
  enlaces: [
    { tipo: "linkedin", url: "https://www.linkedin.com/in/ana" },
    { tipo: "email", url: "mailto:ana@example.org" },
  ],
});

const comunidad = (): Datos => ({
  id: "madrid-qa",
  visible: true,
  nombre: "Madrid QA",
  bio: "Comunidad de testing en Madrid.",
  imagen: "/files/comunidades/madrid-qa.svg",
  enlaces: [{ tipo: "meetup", url: "https://www.meetup.com/madrid-qa" }],
});

/** Rutas con error, ordenadas, para comparar sin depender del orden de Ajv. */
function rutas(tipo: Tipo, datos: unknown): string[] {
  return validarEsquema(tipo, datos).map((e) => e.ruta).sort();
}

Deno.test("ficheros válidos no dan errores", async (t) => {
  const validos: [string, Tipo, Datos][] = [
    ["sesión mínima (remota, sin lugar)", "sesion", sesionMinima()],
    ["sesión completa", "sesion", sesionCompleta()],
    ["sesión a título personal (comunidades vacío)", "sesion", {
      ...sesionMinima(),
      comunidades: [],
    }],
    ["sesión en UTC", "sesion", { ...sesionMinima(), zona: "UTC" }],
    ["sesión en zona con tres niveles", "sesion", {
      ...sesionMinima(),
      zona: "America/Argentina/Buenos_Aires",
    }],
    ["persona", "persona", persona()],
    [
      "persona sin campos opcionales",
      "persona",
      (({ empresa: _e, rol: _r, enlaces: _l, ...p }) => p)(persona()),
    ],
    ["comunidad", "comunidad", comunidad()],
  ];
  for (const [nombre, tipo, datos] of validos) {
    await t.step(nombre, () => assertEquals(validarEsquema(tipo, datos), []));
  }
});

Deno.test("sesión: cada error se señala en su campo", async (t) => {
  const casos: [string, (s: Datos) => void, string[]][] = [
    ["falta el título", (s) => delete s.titulo, ["titulo"]],
    ["campo mal escrito (con tilde)", (s) => (s["descripción"] = "x"), [
      "descripción",
    ]],
    ["inicio con segundos", (s) => (s.inicio = "2027-06-10T19:00:00"), [
      "inicio",
    ]],
    ["inicio sin hora", (s) => (s.inicio = "2027-06-10"), ["inicio"]],
    ["inicio con mes 13", (s) => (s.inicio = "2027-13-10T19:00"), ["inicio"]],
    ["inicio con zona dentro", (s) => (s.inicio = "2027-06-10T19:00+02:00"), [
      "inicio",
    ]],
    ["zona como desfase fijo", (s) => (s.zona = "+02:00"), ["zona"]],
    ["zona en minúsculas", (s) => (s.zona = "europe/madrid"), ["zona"]],
    ["modalidad desconocida", (s) => (s.modalidad = "online"), ["modalidad"]],
    ["presencial sin lugar", (s) => {
      s.modalidad = "presencial";
      delete s.lugar;
    }, ["lugar"]],
    ["híbrida sin lugar", (s) => delete s.lugar, ["lugar"]],
    ["remota sin lugar es válida", (s) => {
      s.modalidad = "remoto";
      delete s.lugar;
    }, []],
    ["lugar sin ciudad", (s) => {
      s.modalidad = "presencial";
      s.lugar = { nombre: "Campus", pais: "ES" };
    }, ["lugar.ciudad"]],
    ["país con nombre en vez de código", (s) => {
      s.modalidad = "presencial";
      s.lugar = { nombre: "Campus", ciudad: "Madrid", pais: "España" };
    }, ["lugar.pais"]],
    ["sin ponentes", (s) => (s.ponentes = []), ["ponentes"]],
    ["ponente repetido", (s) => (s.ponentes = ["ana-garcia", "ana-garcia"]), [
      "ponentes",
    ]],
    ["id con mayúsculas", (s) => (s.id = "Performance_Moderno"), ["id"]],
    ["id de ponente con espacios", (s) => (s.ponentes = ["ana garcia"]), [
      "ponentes[0]",
    ]],
    ["título en varias líneas", (s) => (s.titulo = "Línea 1\nLínea 2"), [
      "titulo",
    ]],
    ["descripción vacía", (s) => (s.descripcion = ""), ["descripcion"]],
    ["duración como texto", (s) => (s.duracion = "90"), ["duracion"]],
    ["duración cero", (s) => (s.duracion = 0), ["duracion"]],
    ["duración con decimales", (s) => (s.duracion = 90.5), ["duracion"]],
    ["idioma escrito en palabras", (s) => (s.idioma = "español"), ["idioma"]],
    ["visible como texto", (s) => (s.visible = "sí"), ["visible"]],
    ["etiqueta con mayúsculas", (s) => (s.etiquetas = ["Performance"]), [
      "etiquetas[0]",
    ]],
    [
      "más de 5 etiquetas",
      (s) => (s.etiquetas = ["a", "b", "c", "d", "e", "f"]),
      ["etiquetas"],
    ],
    [
      "enlace con http",
      (s) => (s.enlaces = [{ tipo: "web", url: "http://x.org" }]),
      ["enlaces[0].url"],
    ],
    [
      "enlace javascript:",
      (s) => (s.enlaces = [{ tipo: "web", url: "javascript:alert(1)" }]),
      ["enlaces[0].url"],
    ],
    [
      "enlace de tipo desconocido",
      (s) => (s.enlaces = [{ tipo: "blog", url: "https://x.org" }]),
      ["enlaces[0].tipo"],
    ],
    ["enlace sin url", (s) => (s.enlaces = [{ tipo: "web" }]), [
      "enlaces[0].url",
    ]],
    [
      "email sin mailto:",
      (s) => (s.enlaces = [{ tipo: "email", url: "ana@example.org" }]),
      ["enlaces[0].url"],
    ],
    [
      "mailto: en un enlace que no es email",
      (s) => (s.enlaces = [{ tipo: "web", url: "mailto:ana@example.org" }]),
      ["enlaces[0].url"],
    ],
    [
      "media de tipo desconocido",
      (s) => (s.media = [{ tipo: "grabacion", url: "https://x.org" }]),
      ["media[0].tipo"],
    ],
    ["material con url y fichero", (s) => (s.material = [{
      tipo: "slides",
      url: "https://x.org/s.pdf",
      fichero: "/files/material/x/s.pdf",
    }]), ["material[0]"]],
    ["material sin url ni fichero", (s) => (s.material = [{ tipo: "foto" }]), [
      "material[0]",
    ]],
    [
      "material fuera de /files/material/",
      (s) => (s.material = [{ tipo: "foto", fichero: "/files/foto.png" }]),
      ["material[0].fichero"],
    ],
    ["varios errores a la vez salen todos", (s) => {
      delete s.titulo;
      s.modalidad = "online";
      s.ponentes = [];
    }, ["modalidad", "ponentes", "titulo"]],
  ];
  for (const [nombre, romper, esperado] of casos) {
    await t.step(nombre, () => {
      const s = sesionCompleta();
      romper(s);
      assertEquals(rutas("sesion", s), esperado);
    });
  }
});

Deno.test("persona y comunidad: imagen en su carpeta", async (t) => {
  const casos: [string, Tipo, Datos, string[]][] = [
    ["persona con imagen de comunidad", "persona", {
      ...persona(),
      imagen: "/files/comunidades/ana-garcia.webp",
    }, ["imagen"]],
    ["persona con imagen SVG", "persona", {
      ...persona(),
      imagen: "/files/personas/ana-garcia.svg",
    }, ["imagen"]],
    ["persona con imagen por URL externa", "persona", {
      ...persona(),
      imagen: "https://x.org/ana.png",
    }, ["imagen"]],
    ["comunidad con imagen de persona", "comunidad", {
      ...comunidad(),
      imagen: "/files/personas/madrid-qa.png",
    }, ["imagen"]],
    ["persona sin bio", "persona", (({ bio: _b, ...p }) => p)(persona()), [
      "bio",
    ]],
    ["persona con campo de otra cosa", "persona", {
      ...persona(),
      ponentes: ["x"],
    }, ["ponentes"]],
  ];
  for (const [nombre, tipo, datos, esperado] of casos) {
    await t.step(nombre, () => assertEquals(rutas(tipo, datos), esperado));
  }
});

Deno.test("los mensajes explican el formato en lenguaje llano", () => {
  const errores = validarEsquema("sesion", {
    ...sesionMinima(),
    inicio: "10/06/2027 19:00",
  });
  assertEquals(errores, [{
    ruta: "inicio",
    mensaje:
      "no tiene el formato esperado: AAAA-MM-DDTHH:MM, p. ej. 2027-06-10T19:00",
  }]);
});

Deno.test("YAML: inicio sin comillas llega como texto (sin segundos no es un timestamp)", () => {
  const sinSegundos = parse("inicio: 2027-06-10T19:00") as Datos;
  assertEquals(sinSegundos.inicio, "2027-06-10T19:00");

  // Con segundos, YAML lo convierte en Date: el esquema lo rechaza y no se cuela una hora
  // interpretada en la zona de la máquina que construye.
  const conSegundos = parse("inicio: 2027-06-10T19:00:00") as Datos;
  assertInstanceOf(conSegundos.inicio, Date);
  assertEquals(
    rutas("sesion", { ...sesionMinima(), inicio: conSegundos.inicio }),
    ["inicio"],
  );
});

Deno.test("_data/etiquetas.yml cumple su esquema", async () => {
  const etiquetas = parse(await Deno.readTextFile("_data/etiquetas.yml"));
  assertEquals(validarEsquema("etiquetas", etiquetas), []);
  assertEquals(rutas("etiquetas", []), ["(raíz)"]);
  assertEquals(rutas("etiquetas", [{ id: "ia" }]), ["[0].nombre"]);
});
