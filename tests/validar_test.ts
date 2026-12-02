/**
 * Tests de lib/validar.ts: lo que un esquema no puede ver.
 *
 * Datos en memoria y un "disco" falso (un Map de ruta → bytes): cada caso parte de una
 * edición válida, rompe una cosa y comprueba exactamente qué errores salen.
 */
import { assertEquals } from "@std/assert";
import type { Conjunto, Fichero, Problema } from "../lib/datos.ts";
import {
  MAX_IMAGEN,
  revisarFecha,
  revisarFichero,
  revisarMarkdown,
  validar,
} from "../lib/validar.ts";

type Datos = Record<string, unknown>;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
);

function fichero(carpeta: string, datos: Datos): Fichero {
  const id = String(datos.id);
  return { ruta: `_data/${carpeta}/${id}.yml`, nombre: id, datos };
}

const sesion = (cambios: Datos = {}): Datos => ({
  id: "performance-moderno",
  visible: true,
  inicio: "2027-06-10T19:00",
  zona: "Europe/Madrid",
  titulo: "Performance moderno",
  descripcion: "Una charla sobre **performance**. [Más](https://example.org).",
  modalidad: "remoto",
  idioma: "es",
  etiquetas: ["performance"],
  ponentes: ["ana-garcia"],
  comunidades: ["madrid-qa"],
  ...cambios,
});

const persona = (cambios: Datos = {}): Datos => ({
  id: "ana-garcia",
  visible: true,
  nombre: "Ana García",
  bio: "Lleva 10 años probando cosas.",
  imagen: "/files/personas/ana-garcia.png",
  ...cambios,
});

const comunidad = (cambios: Datos = {}): Datos => ({
  id: "madrid-qa",
  visible: true,
  nombre: "Madrid QA",
  bio: "Comunidad de testing.",
  imagen: "/files/comunidades/madrid-qa.svg",
  ...cambios,
});

interface Edicion {
  sesiones?: Datos[];
  personas?: Datos[];
  comunidades?: Datos[];
  etiquetas?: Datos[];
  disco?: Record<string, Uint8Array>;
}

function edicion(
  e: Edicion = {},
): { conjunto: Conjunto; leer: (r: string) => Uint8Array | null } {
  const disco: Record<string, Uint8Array> = {
    "/files/personas/ana-garcia.png": PNG,
    "/files/comunidades/madrid-qa.svg": SVG,
    ...e.disco,
  };
  return {
    conjunto: {
      sesiones: (e.sesiones ?? [sesion()]).map((d) => fichero("sesiones", d)),
      personas: (e.personas ?? [persona()]).map((d) => fichero("personas", d)),
      comunidades: (e.comunidades ?? [comunidad()]).map((d) =>
        fichero("comunidades", d)
      ),
      etiquetas: {
        ruta: "_data/etiquetas.yml",
        nombre: "etiquetas",
        datos: e.etiquetas ?? [{ id: "performance", nombre: "Performance" }],
      },
      idsBloques: ["agenda", "ponentes", "contacto"],
    },
    leer: (ruta) => disco[ruta] ?? null,
  };
}

/** "fichero › campo" de cada error, para comparar de un vistazo. */
const donde = (ps: Problema[]) =>
  ps.map((p) => `${p.fichero} › ${p.ruta ?? ""}`).sort();

function errores(e: Edicion = {}): string[] {
  const { conjunto, leer } = edicion(e);
  return donde(validar(conjunto, leer).errores);
}

const S = "_data/sesiones/performance-moderno.yml";
const P = "_data/personas/ana-garcia.yml";
const C = "_data/comunidades/madrid-qa.yml";

Deno.test("una edición correcta no da errores ni avisos", () => {
  const { conjunto, leer } = edicion();
  assertEquals(validar(conjunto, leer), { errores: [], avisos: [] });
});

Deno.test("ids y referencias", async (t) => {
  const casos: [string, Edicion, string[]][] = [
    ["ponente que no existe", { sesiones: [sesion({ ponentes: ["luis"] })] }, [
      `${S} › ponentes[0]`,
    ]],
    ["comunidad que no existe", {
      sesiones: [sesion({ comunidades: ["bcn-qa"] })],
    }, [
      `${S} › comunidades[0]`,
    ]],
    ["sesión visible con ponente oculto", {
      personas: [persona({ visible: false })],
    }, [`${S} › ponentes[0]`]],
    ["sesión visible con comunidad oculta", {
      comunidades: [comunidad({ visible: false })],
    }, [`${S} › comunidades[0]`]],
    ["sesión oculta con ponente oculto: correcto", {
      sesiones: [sesion({ visible: false })],
      personas: [persona({ visible: false })],
    }, []],
    ["sesión a título personal (sin comunidades)", {
      sesiones: [sesion({ comunidades: [] })],
      comunidades: [],
    }, []],
    ["etiqueta que no está en la lista", {
      sesiones: [sesion({ etiquetas: ["contratos"] })],
    }, [
      `${S} › etiquetas[0]`,
    ]],
    ["etiqueta repetida en la lista", {
      etiquetas: [{ id: "performance", nombre: "A" }, {
        id: "performance",
        nombre: "B",
      }],
    }, ["_data/etiquetas.yml › [1].id"]],
    ["persona y comunidad con el mismo id", {
      sesiones: [sesion({ ponentes: ["madrid-qa"] })],
      personas: [
        persona({ id: "madrid-qa", imagen: "/files/personas/madrid-qa.png" }),
      ],
      disco: { "/files/personas/madrid-qa.png": PNG },
    }, [`${C} › id`]],
    ["sesión con el id de un bloque de la página", {
      sesiones: [sesion({ id: "agenda" })],
    }, ["_data/sesiones/agenda.yml › id"]],
  ];
  for (const [nombre, e, esperado] of casos) {
    await t.step(nombre, () => assertEquals(errores(e), esperado));
  }

  await t.step("id distinto del nombre del fichero", () => {
    const { conjunto, leer } = edicion();
    conjunto.sesiones[0] = {
      ...conjunto.sesiones[0],
      ruta: "_data/sesiones/otra.yml",
      nombre: "otra",
    };
    const { errores } = validar(conjunto, leer);
    assertEquals(donde(errores), ["_data/sesiones/otra.yml › id"]);
    assertEquals(
      errores[0].mensaje,
      'debe coincidir con el nombre del fichero: "otra" (o renombra el fichero a performance-moderno.yml)',
    );
  });

  await t.step("un fallo de esquema no arrastra errores en cascada", () => {
    // La persona tiene mal la bio, pero existe: la sesión que la referencia no debe
    // dar además "no existe _data/personas/ana-garcia.yml".
    assertEquals(errores({ personas: [persona({ bio: "" })] }), [`${P} › bio`]);
  });
});

Deno.test("fecha y zona horaria reales", async (t) => {
  const casos: [string, string, string, string | null][] = [
    ["hora normal", "2027-06-10T19:00", "Europe/Madrid", null],
    [
      "otra zona con tres niveles",
      "2027-06-10T19:00",
      "America/Argentina/Buenos_Aires",
      null,
    ],
    ["30 de febrero", "2027-02-30T19:00", "Europe/Madrid", "inicio"],
    [
      "29 de febrero en año no bisiesto",
      "2027-02-29T19:00",
      "Europe/Madrid",
      "inicio",
    ],
    [
      "29 de febrero en año bisiesto",
      "2028-02-29T19:00",
      "Europe/Madrid",
      null,
    ],
    ["zona mal escrita", "2027-06-10T19:00", "Europe/Madird", "zona"],
    // Último domingo de marzo de 2027: en Madrid se pasa de 02:00 a 03:00.
    [
      "hora que no existe por el cambio de hora",
      "2027-03-28T02:30",
      "Europe/Madrid",
      "inicio",
    ],
    // Último domingo de octubre de 2027: de 03:00 se vuelve a 02:00; 02:30 pasa dos veces.
    [
      "hora que se repite por el cambio de hora",
      "2027-10-31T02:30",
      "Europe/Madrid",
      "inicio",
    ],
    [
      "la misma hora en una zona sin cambio de hora",
      "2027-03-28T02:30",
      "America/Mexico_City",
      null,
    ],
  ];
  for (const [nombre, inicio, zona, esperado] of casos) {
    await t.step(
      nombre,
      () => assertEquals(revisarFecha(inicio, zona)?.ruta ?? null, esperado),
    );
  }
  await t.step("llega a validate", () => {
    assertEquals(
      errores({ sesiones: [sesion({ inicio: "2027-02-30T19:00" })] }),
      [`${S} › inicio`],
    );
  });
});

Deno.test("markdown: sin HTML crudo y solo enlaces seguros", async (t) => {
  const casos: [string, string, number][] = [
    ["texto normal", "Hola **mundo**, _qué tal_.", 0],
    ["comparación con <", "Si a < b y b > c, entonces…", 0],
    ["autoenlace https", "Más en <https://example.org>.", 0],
    ["HTML dentro de código en línea", "Usa `<div>` para agrupar.", 0],
    ["HTML dentro de un bloque de código", "```\n<script>x</script>\n```", 0],
    ["enlace https", "[web](https://example.org)", 0],
    ["enlace a un ancla", "[agenda](#agenda)", 0],
    ["enlace interno", "[logo](/files/logo.png)", 0],
    ["enlace mailto", "[escríbenos](mailto:hola@example.org)", 0],
    ["script", "Hola <script>alert(1)</script>", 1],
    ["imagen con onerror", '<img src=x onerror="alert(1)">', 1],
    ["salto de línea en HTML", "Línea 1<br>Línea 2", 1],
    ["comentario HTML", "Texto <!-- oculto -->", 1],
    ["enlace javascript:", "[x](javascript:alert(1))", 1],
    ["enlace http", "[x](http://example.org)", 1],
    ["enlace sin esquema a otro dominio", "[x](//evil.example)", 1],
    ["enlace data:", "[x](data:text/html,hola)", 1],
    ["referencia javascript:", "[x][r]\n\n[r]: javascript:alert(1)", 1],
    ["autoenlace http", "<http://example.org>", 1],
    ["autoenlace javascript:", "<javascript:alert(1)>", 1],
    ["etiqueta <a> con href", '<a href="https://example.org">x</a>', 1],
  ];
  for (const [nombre, texto, n] of casos) {
    await t.step(nombre, () => assertEquals(revisarMarkdown(texto).length, n));
  }
  await t.step("llega a validate en descripción y bio", () => {
    assertEquals(
      errores({
        sesiones: [sesion({ descripcion: "<b>hola</b>" })],
        personas: [persona({ bio: "[x](javascript:1)" })],
      }),
      [`${P} › bio`, `${S} › descripcion`],
    );
  });
});

Deno.test("imágenes y ficheros", async (t) => {
  const leer = (disco: Record<string, Uint8Array>) => (r: string) =>
    disco[r] ?? null;
  const casos: [string, string, Record<string, Uint8Array>, string | null][] = [
    [
      "png correcto",
      "/files/personas/a.png",
      { "/files/personas/a.png": PNG },
      null,
    ],
    [
      "no existe",
      "/files/personas/a.png",
      {},
      "no existe el fichero files/personas/a.png",
    ],
    ["png que no es png", "/files/personas/a.png", {
      "/files/personas/a.png": new TextEncoder().encode("hola"),
    }, "el contenido no es un .png válido"],
    ["jpg que en realidad es png", "/files/personas/a.jpg", {
      "/files/personas/a.jpg": PNG,
    }, "el contenido no es un .jpg válido"],
    ["demasiado grande", "/files/personas/a.png", {
      "/files/personas/a.png": new Uint8Array(MAX_IMAGEN + 1).fill(0x89, 0, 1)
        .fill(0x50, 1, 2)
        .fill(0x4e, 2, 3).fill(0x47, 3, 4),
    }, "pesa 1.0 MB; el máximo es 1.0 MB"],
    ["svg limpio", "/files/comunidades/a.svg", {
      "/files/comunidades/a.svg": SVG,
    }, null],
    ["svg con script", "/files/comunidades/a.svg", {
      "/files/comunidades/a.svg": new TextEncoder().encode(
        "<svg><script>alert(1)</script></svg>",
      ),
    }, "SVG con contenido no permitido (<script)"],
    ["svg con onload", "/files/comunidades/a.svg", {
      "/files/comunidades/a.svg": new TextEncoder().encode(
        '<svg onload="alert(1)"></svg>',
      ),
    }, "SVG con contenido no permitido (onload=)"],
  ];
  for (const [nombre, ruta, disco, esperado] of casos) {
    await t.step(
      nombre,
      () =>
        assertEquals(revisarFichero(ruta, leer(disco), MAX_IMAGEN), esperado),
    );
  }

  await t.step("la imagen de la persona no existe", () => {
    const e = edicion();
    assertEquals(donde(validar(e.conjunto, () => null).errores), [
      `${C} › imagen`,
      `${P} › imagen`,
    ]);
  });
  await t.step("la imagen no se llama como el id", () => {
    assertEquals(
      errores({
        personas: [persona({ imagen: "/files/personas/ana.png" })],
        disco: { "/files/personas/ana.png": PNG },
      }),
      [`${P} › imagen`],
    );
  });
  await t.step("material con fichero que no existe", () => {
    assertEquals(
      errores({
        sesiones: [sesion({
          material: [{
            tipo: "slides",
            fichero: "/files/material/performance-moderno/slides.pdf",
          }],
        })],
      }),
      [`${S} › material[0].fichero`],
    );
  });
});

Deno.test("avisos: lo que no saldrá en la web", () => {
  const { conjunto, leer } = edicion({
    sesiones: [sesion({ visible: false })],
    personas: [
      persona(),
      persona({ id: "luis-perez", imagen: "/files/personas/luis-perez.png" }),
    ],
    etiquetas: [{ id: "performance", nombre: "Performance" }, {
      id: "ia",
      nombre: "IA",
    }],
    disco: { "/files/personas/luis-perez.png": PNG },
  });
  const { errores, avisos } = validar(conjunto, leer);
  assertEquals(errores, []);
  assertEquals(avisos.map((a) => `${a.fichero}: ${a.mensaje}`), [
    `${P}: no tiene sesiones visibles: no saldrá en la web hasta que tenga alguna`,
    "_data/personas/luis-perez.yml: ninguna sesión la referencia: ¿sobra?",
    `${C}: no tiene sesiones visibles: no saldrá en la web hasta que tenga alguna`,
    "_data/etiquetas.yml: sin sesiones visibles (no salen en la web): performance, ia",
  ]);
});
