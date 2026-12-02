/**
 * Tests de lib/generador.ts: de los datos a los bloques de TOP (C2) y el manifiesto (C6).
 */
import { assertEquals, assertThrows } from "@std/assert";
import {
  type Bloque,
  construir,
  type Datos,
  desfase,
  tituloDia,
} from "../lib/generador.ts";
import type { Perfil, Sesion } from "../lib/tipos.ts";

const AHORA = Temporal.Instant.from("2027-06-15T12:00:00Z");

const BASE: Bloque[] = [
  { type: "hero", title: "Mes de QA" },
  { type: "calendar", datos: "sesiones", id: "agenda", title: "Agenda" },
  { type: "speakers", datos: "personas", id: "ponentes", title: "Ponentes" },
  {
    type: "speakers",
    datos: "comunidades",
    id: "organizan",
    title: "Organizan",
  },
  { type: "contact", id: "contacto" },
];

const sesion = (id: string, cambios: Partial<Sesion> = {}): Sesion => ({
  id,
  visible: true,
  inicio: "2027-06-10T19:00",
  zona: "Europe/Madrid",
  titulo: `Título ${id}`,
  descripcion: "Descripción.",
  modalidad: "remoto",
  idioma: "es",
  ponentes: ["ana"],
  ...cambios,
});

const perfil = (
  id: string,
  nombre: string,
  cambios: Partial<Perfil> = {},
): Perfil => ({
  id,
  visible: true,
  nombre,
  bio: "Bio.",
  imagen: `/files/personas/${id}.png`,
  ...cambios,
});

const datos = (cambios: Partial<Datos> = {}): Datos => ({
  sesiones: [sesion("s1")],
  personas: [perfil("ana", "Ana")],
  comunidades: [],
  etiquetas: [{ id: "ia", nombre: "IA" }],
  ...cambios,
});

const bloque = (blocks: Bloque[], id: string) =>
  blocks.find((b) => b.id === id)!;
const eventos = (blocks: Bloque[]): string[] =>
  bloque(blocks, "agenda").days.flatMap((d: Bloque) =>
    d.events.map((e: Bloque) => `${d.title} ${e.time} ${e.id}`)
  );

Deno.test("la página base: fijos intactos, marcas `datos` sustituidas", () => {
  const { blocks } = construir(datos(), BASE, AHORA);
  assertEquals(blocks[0], BASE[0]);
  assertEquals(blocks.at(-1), BASE.at(-1));
  assertEquals(blocks.some((b) => "datos" in b), false);
});

Deno.test("orden: días por fecha local; dentro del día, por el instante real", () => {
  const { blocks } = construir(
    datos({
      sesiones: [
        // Llegan desordenadas, como los PR.
        sesion("tarde", { inicio: "2027-06-10T19:00" }),
        sesion("mexico", {
          inicio: "2027-06-10T18:30",
          zona: "America/Mexico_City",
        }),
        sesion("manana", { inicio: "2027-06-10T10:00" }),
        sesion("otro-dia", { inicio: "2027-06-03T19:00" }),
      ],
    }),
    BASE,
    AHORA,
  );
  assertEquals(eventos(blocks), [
    "Jueves, 3 de junio 19:00 (UTC+2) otro-dia",
    "Jueves, 10 de junio 10:00 (UTC+2) manana",
    "Jueves, 10 de junio 19:00 (UTC+2) tarde",
    // 18:30 en México (UTC-6) son las 02:30 del día 11 en Madrid: va después de "tarde".
    "Jueves, 10 de junio 18:30 (UTC-6) mexico",
  ]);
});

Deno.test("solo lo visible", async (t) => {
  await t.step("sesión oculta: fuera del calendario y del manifiesto", () => {
    const r = construir(
      datos({ sesiones: [sesion("s1"), sesion("oculta", { visible: false })] }),
      BASE,
      AHORA,
    );
    assertEquals(eventos(r.blocks).map((e) => e.split(" ").at(-1)), ["s1"]);
    assertEquals(r.manifiesto.sesiones.map((s) => s.id), ["s1"]);
  });
  await t.step("persona solo en sesiones ocultas: no sale", () => {
    const { blocks } = construir(
      datos({
        sesiones: [
          sesion("s1"),
          sesion("oculta", { visible: false, ponentes: ["luis"] }),
        ],
        personas: [perfil("ana", "Ana"), perfil("luis", "Luis")],
      }),
      BASE,
      AHORA,
    );
    assertEquals(bloque(blocks, "ponentes").speakers.map((p: Bloque) => p.id), [
      "ana",
    ]);
  });
  await t.step("persona oculta: no sale aunque tenga sesión", () => {
    const { blocks } = construir(
      datos({ personas: [perfil("ana", "Ana", { visible: false })] }),
      BASE,
      AHORA,
    );
    assertEquals(bloque(blocks, "ponentes").speakers, []);
    assertEquals(bloque(blocks, "agenda").days[0].events[0].speakers, []);
  });
  await t.step(
    "sin comunidades visibles, el bloque Organizan desaparece",
    () => {
      const { blocks } = construir(datos(), BASE, AHORA);
      assertEquals(bloque(blocks, "organizan"), undefined);
    },
  );
});

Deno.test("personas y comunidades: orden alfabético y formato speakers", () => {
  const { blocks } = construir(
    datos({
      sesiones: [
        sesion("s1", {
          ponentes: ["zoe", "alvaro", "ana"],
          comunidades: ["qa-bcn"],
        }),
      ],
      personas: [
        perfil("zoe", "Zoe"),
        perfil("ana", "Ana", {
          empresa: "ACME",
          rol: "QA",
          enlaces: [{ tipo: "linkedin", url: "https://linkedin.com/in/ana" }, {
            tipo: "meetup",
            url: "https://meetup.com/x",
          }],
        }),
        perfil("alvaro", "Álvaro"),
      ],
      comunidades: [
        perfil("qa-bcn", "QA Barcelona", {
          imagen: "/files/comunidades/qa-bcn.svg",
        }),
      ],
    }),
    BASE,
    AHORA,
  );
  // "Álvaro" va antes que "Ana": se ordena como en castellano, no por código de carácter.
  assertEquals(bloque(blocks, "ponentes").speakers.map((p: Bloque) => p.name), [
    "Álvaro",
    "Ana",
    "Zoe",
  ]);
  assertEquals(bloque(blocks, "ponentes").speakers[1], {
    id: "ana",
    name: "Ana",
    company: "ACME",
    role: "QA",
    bio: "Bio.",
    image: "/files/personas/ana.png",
    links: [
      { icon: "linkedin-logo", url: "https://linkedin.com/in/ana" },
      { icon: "users-three", url: "https://meetup.com/x" },
    ],
  });
  assertEquals(bloque(blocks, "organizan").speakers.map((c: Bloque) => c.id), [
    "qa-bcn",
  ]);
  // El calendario mantiene el orden de ponentes de la sesión.
  assertEquals(bloque(blocks, "agenda").days[0].events[0].speakers, [
    "zoe",
    "alvaro",
    "ana",
  ]);
});

Deno.test("evento: degradación de los campos que TOP aún no tiene", () => {
  const { blocks } = construir(
    datos({
      sesiones: [sesion("s1", {
        duracion: 90,
        subtitulo: "Con demo",
        modalidad: "hibrido",
        idioma: "en",
        lugar: {
          nombre: "Campus [Norte]",
          ciudad: "Madrid",
          pais: "ES",
          url: "https://maps.example.org/x",
        },
        etiquetas: ["ia"],
        enlaces: [{
          tipo: "registro",
          url: "https://meetup.com/e/1",
          texto: "Apúntate",
        }, {
          tipo: "streaming",
          url: "https://youtube.com/live/(x)",
        }],
        media: [{ tipo: "podcast", url: "https://pod.example.org/1" }],
        material: [{
          tipo: "slides",
          fichero: "/files/material/s1/slides.pdf",
        }],
        comunidades: ["qa-bcn", "madrid-qa"],
      })],
      comunidades: [
        perfil("qa-bcn", "QA Barcelona", {
          imagen: "/files/comunidades/qa-bcn.svg",
        }),
        perfil("madrid-qa", "Madrid QA", {
          imagen: "/files/comunidades/madrid-qa.svg",
        }),
      ],
    }),
    BASE,
    AHORA,
  );
  const e = bloque(blocks, "agenda").days[0].events[0];
  assertEquals(e.time, "19:00–20:30 (UTC+2)");
  assertEquals(e.label, "Híbrido · Madrid · EN");
  assertEquals(e.subtitle, "Con demo · Organiza: QA Barcelona y Madrid QA");
  assertEquals(
    e.description,
    [
      "Descripción.",
      "**Lugar:** [Campus \\[Norte\\]](<https://maps.example.org/x>), Madrid",
      "- [Apúntate](<https://meetup.com/e/1>)\n- [Streaming](<https://youtube.com/live/(x)>)",
      "**Después de la sesión:**\n\n- [Podcast](<https://pod.example.org/1>)",
      "**Material:**\n\n- [Slides](</files/material/s1/slides.pdf>)",
      "*IA*",
    ].join("\n\n"),
  );
});

Deno.test("seguridad: el texto de los datos no puede inyectar HTML", () => {
  const { blocks } = construir(
    datos({
      sesiones: [sesion("s1", {
        titulo: "<script>alert(1)</script>",
        subtitulo: 'a "b" & <c>',
        descripcion: "Hola <img src=x onerror=alert(1)>",
      })],
      personas: [perfil("ana", "<b>Ana</b>", { bio: "<script>x</script>" })],
    }),
    BASE,
    AHORA,
  );
  const e = bloque(blocks, "agenda").days[0].events[0];
  assertEquals(e.title, "&lt;script&gt;alert(1)&lt;/script&gt;");
  assertEquals(e.subtitle, "a &quot;b&quot; &amp; &lt;c&gt;");
  assertEquals(e.description, "Hola &lt;img src=x onerror=alert(1)>");
  assertEquals(
    bloque(blocks, "ponentes").speakers[0].name,
    "&lt;b&gt;Ana&lt;/b&gt;",
  );
  assertEquals(
    bloque(blocks, "ponentes").speakers[0].bio,
    "&lt;script>x&lt;/script>",
  );
});

Deno.test("manifiesto C6", () => {
  const { manifiesto } = construir(
    datos({
      sesiones: [
        sesion("pasada", { inicio: "2027-06-10T19:00", duracion: 60 }),
        sesion("futura", {
          inicio: "2027-06-20T19:00",
          enlaces: [{ tipo: "web", url: "https://x.org" }],
        }),
      ],
    }),
    BASE,
    AHORA,
  );
  assertEquals(manifiesto.generado, "2027-06-15T12:00:00Z");
  assertEquals(manifiesto.sesiones[0], {
    id: "pasada",
    ancla: "#pasada",
    titulo: "Título pasada",
    inicio: "2027-06-10T19:00",
    zona: "Europe/Madrid",
    inicioUtc: "2027-06-10T17:00:00Z",
    finUtc: "2027-06-10T18:00:00Z",
    celebrada: true,
    ponentes: [{ id: "ana", nombre: "Ana" }],
    comunidades: [],
    enlaces: [],
  });
  assertEquals(manifiesto.sesiones[1].celebrada, false);
  assertEquals(manifiesto.sesiones[1].enlaces, ["https://x.org"]);
});

Deno.test("fechas: título del día y desfase", async (t) => {
  await t.step("título sin año y con mayúscula", () => {
    assertEquals(
      tituloDia(Temporal.PlainDate.from("2027-06-01")),
      "Martes, 1 de junio",
    );
  });
  await t.step("desfases", () => {
    assertEquals(desfase("+02:00"), "UTC+2");
    assertEquals(desfase("-06:00"), "UTC-6");
    assertEquals(desfase("+05:30"), "UTC+5:30");
    assertEquals(desfase("+00:00"), "UTC");
  });
  await t.step("el desfase es el de ese día (horario de invierno)", () => {
    const { blocks } = construir(
      datos({ sesiones: [sesion("s1", { inicio: "2027-01-14T19:00" })] }),
      BASE,
      AHORA,
    );
    assertEquals(
      bloque(blocks, "agenda").days[0].events[0].time,
      "19:00 (UTC+1)",
    );
  });
});

Deno.test("página base mal marcada: error claro", async (t) => {
  const casos: [string, Bloque[], string][] = [
    [
      "sin calendario",
      BASE.filter((b) => b.datos !== "sesiones"),
      "exactamente un bloque con datos: sesiones (hay 0)",
    ],
    [
      "dos calendarios",
      [...BASE, { type: "calendar", datos: "sesiones" }],
      "exactamente un bloque con datos: sesiones (hay 2)",
    ],
    ["datos en un bloque de otro tipo", [...BASE, {
      type: "faq",
      datos: "personas",
    }], "datos: personas va en un bloque speakers, no faq"],
    [
      "datos desconocidos",
      [...BASE, { type: "speakers", datos: "ponentes" }],
      'datos: "ponentes" no existe',
    ],
    [
      "comunidades antes que personas",
      [BASE[0], BASE[1], BASE[3], BASE[2]],
      "debe ser el primer bloque speakers",
    ],
  ];
  for (const [nombre, base, mensaje] of casos) {
    await t.step(nombre, () => {
      assertThrows(() => construir(datos(), base, AHORA), Error, mensaje);
    });
  }
});
