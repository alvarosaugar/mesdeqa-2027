/**
 * Los datos de 2025, pasados a ficheros sueltos (C1), producen la misma agenda que el
 * `index.yml` escrito a mano en 2025.
 *
 * - Original: tests/fixtures/2025/index.yml (tal cual estaba en el repo).
 * - Migrados: tests/fixtures/2025-migrada/ (conversión única; no hay importador de
 *   ediciones anteriores, se decidió el 2026-11-29). Lo que 2025 no tenía y C1 exige se
 *   rellenó: hora de las dos sesiones remotas, `lugar` con la ciudad de la comunidad.
 * - Imágenes: se leen las de 2025 que siguen en `files/`, con el nombre nuevo.
 *
 * "Misma agenda" = mismos días en el mismo orden, mismas sesiones por día en el mismo orden,
 * misma hora donde 2025 la daba, mismos ponentes y comunidades, y los bloques de ponentes y
 * comunidades con las mismas personas reales (el relleno de la plantilla, fuera).
 */
import { assert, assertEquals } from "@std/assert";
import { parse } from "@std/yaml";
import { cargar, lectorDeFicheros } from "../lib/datos.ts";
import { validar } from "../lib/validar.ts";
import { type Bloque, construir, tituloDia } from "../lib/generador.ts";
import { escaparHtml } from "../lib/texto.ts";
import type { Etiqueta, Perfil, Sesion } from "../lib/tipos.ts";

const MIGRADA = "tests/fixtures/2025-migrada";
const ORIGINAL = parse(
  await Deno.readTextFile("tests/fixtures/2025/index.yml"),
) as { blocks: Bloque[] };

// Ids de 2025 → ids C1. En 2025 las comunidades a veces iban como ponentes.
const PERSONAS: Record<string, string> = {
  jpb: "jordi-puig-bou",
  jonathanVilla: "jonathan-vila",
  leandro: "leandro-melendez",
  luisThur: "luis-thur",
  mauroGioberti: "mauro-gioberti",
  QAMakersTeam: "qamakers-team",
};
const COMUNIDADES: Record<string, string> = {
  madridgug: "madridgug",
  madridjug: "madridjug",
  MoTB: "mot-barcelona",
  MoTV: "mot-valencia",
  QAMakers: "qamakers",
  WebPerfBarcelona: "webperf-barcelona",
};
const IMAGENES: Record<string, string> = {
  "/files/personas/jordi-puig-bou.jpeg": "/files/jordipb.jpeg",
  "/files/personas/jonathan-vila.png": "/files/jon.png",
  "/files/personas/leandro-melendez.jpg": "/files/Leandro_Melendez.jpg",
  "/files/personas/luis-thur.png": "/files/luisThur.png",
  "/files/personas/mauro-gioberti.jpg": "/files/maurogioberti.jpg",
  "/files/personas/qamakers-team.png": "/files/qamakers.png",
  "/files/comunidades/madridgug.png": "/files/madridgug-1.png",
  "/files/comunidades/madridjug.webp": "/files/madridjug.webp",
  "/files/comunidades/mot-barcelona.png": "/files/MoT Logo_Square Purple-1.png",
  "/files/comunidades/mot-valencia.webp": "/files/MoTV.webp",
  "/files/comunidades/qamakers.png": "/files/qamakers.png",
  "/files/comunidades/webperf-barcelona.avif": "/files/webPerfBarcelona.avif",
};
const leerDelRepo = lectorDeFicheros(".");
const leer = (ruta: string) =>
  ruta in IMAGENES ? leerDelRepo(IMAGENES[ruta]) : null;

const { conjunto, problemas } = await cargar(MIGRADA);
const informe = validar(conjunto, leer);
const base = parse(
  await Deno.readTextFile(`${MIGRADA}/block_pages/index.yml`),
) as { blocks: Bloque[] };
const { blocks, manifiesto } = construir(
  {
    sesiones: conjunto.sesiones.map((f) => f.datos as Sesion),
    personas: conjunto.personas.map((f) => f.datos as Perfil),
    comunidades: conjunto.comunidades.map((f) => f.datos as Perfil),
    etiquetas: conjunto.etiquetas!.datos as Etiqueta[],
  },
  base.blocks,
  Temporal.Instant.from("2027-06-01T00:00:00Z"),
);

const de = (bs: Bloque[], tipo: string, n = 0) =>
  bs.filter((b) => b.type === tipo)[n];
/** "19:00 (UTC +2)" y "19:00 (UTC+2)" son la misma hora. */
const sinEspacios = (s: string) => s.replace(/\s+/g, "");

Deno.test("2025 migrada: pasa validate sin errores", () => {
  assertEquals([...problemas, ...informe.errores], []);
});

Deno.test("2025 migrada: misma agenda", () => {
  // Los días con fecha; "Sesiones organizadas" era el relleno de la plantilla.
  const original = de(ORIGINAL.blocks, "calendar").days
    .filter((d: Bloque) => /^\d+\/\d+\/\d+$/.test(d.title));
  const generada = de(blocks, "calendar").days;

  assertEquals(
    generada.map((d: Bloque) => d.title),
    original.map((d: Bloque) => {
      const [dia, mes, anio] = d.title.split("/").map(Number);
      return tituloDia(new Temporal.PlainDate(anio, mes, dia));
    }),
  );

  const porTitulo = new Map(manifiesto.sesiones.map((s) => [s.titulo, s]));
  original.forEach((dia: Bloque, i: number) => {
    const eventos = generada[i].events;
    assertEquals(
      eventos.map((e: Bloque) => e.title),
      dia.events.map((e: Bloque) => escaparHtml(e.title.trim())),
      `orden del día ${dia.title}`,
    );
    dia.events.forEach((viejo: Bloque, j: number) => {
      const nuevo = eventos[j];
      const sesion = porTitulo.get(viejo.title.trim())!;
      if (viejo.time) {
        assertEquals(sinEspacios(nuevo.time), sinEspacios(viejo.time));
      }
      assertEquals(
        nuevo.speakers,
        viejo.speakers.filter((s: string) => s in PERSONAS).map((s: string) =>
          PERSONAS[s]
        ),
      );
      // La comunidad que 2025 ponía como ponente sigue asociada a la sesión.
      for (const s of viejo.speakers.filter((s: string) => s in COMUNIDADES)) {
        assert(
          sesion.comunidades.some((c) => c.id === COMUNIDADES[s]),
          `${viejo.title}: falta la comunidad ${s}`,
        );
      }
      assertEquals(nuevo.label.split(" · ")[0].toLowerCase(), viejo.label);
    });
  });
});

/** Personas o comunidades reales de un bloque speakers de 2025, con el id nuevo. */
function reales(bloque: Bloque, ids: Record<string, string>) {
  return bloque.speakers
    .filter((p: Bloque) => p.id in ids)
    .map((p: Bloque) => ({
      id: ids[p.id],
      name: escaparHtml(p.name.trim()),
      bio: p.bio.trim(), // el generador quita el salto final; en markdown es igual
      // C1 solo admite https: el único http de 2025 (un perfil de X) pasa a https.
      urls: p.links.map((l: Bloque) =>
        escaparHtml(l.url.replace(/^http:/, "https:"))
      ),
    }))
    .sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id));
}
function generados(bloque: Bloque) {
  return bloque.speakers
    .map((p: Bloque) => ({
      id: p.id,
      name: p.name,
      bio: p.bio,
      urls: p.links.map((l: Bloque) => l.url),
    }))
    .sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id));
}

Deno.test("2025 migrada: mismos ponentes, sin el relleno de la plantilla", () => {
  assertEquals(
    generados(de(blocks, "speakers", 0)),
    reales(de(ORIGINAL.blocks, "speakers", 0), PERSONAS),
  );
});

Deno.test("2025 migrada: mismas comunidades, sin el relleno de la plantilla", () => {
  assertEquals(
    generados(de(blocks, "speakers", 1)),
    reales(de(ORIGINAL.blocks, "speakers", 1), COMUNIDADES),
  );
});

Deno.test("2025 migrada: el resto de la página no cambia", () => {
  const fijos = (bs: Bloque[]) =>
    bs.filter((b) => b.type !== "calendar" && b.type !== "speakers");
  assertEquals(fijos(blocks), fijos(ORIGINAL.blocks));
});
