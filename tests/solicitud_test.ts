/**
 * Tests del JSON Schema de la solicitud de alta (contrato C5, schema/solicitud.schema.json).
 *
 * Igual que esquema_test.ts: cada caso parte de una solicitud válida, le aplica un cambio y
 * comprueba EXACTAMENTE en qué campos falla. La solicitud reutiliza los campos de C1 con
 * `$ref`, así que aquí no se repiten todos los casos de formato (fecha, zona, URL…): basta
 * con uno por campo para comprobar que la referencia está bien enganchada.
 */
import { assertEquals } from "@std/assert";
import { validarEsquema } from "../lib/esquema.ts";

type Datos = Record<string, unknown>;

const minima = (): Datos => ({
  sesion: {
    inicio: "2027-06-10T19:00",
    zona: "Europe/Madrid",
    titulo: "Performance moderno",
    descripcion: "Una charla sobre **performance**.",
    modalidad: "remoto",
    idioma: "es",
  },
  ponentes: [{ tipo: "existente", nombre: "Ana García" }],
});

const completa = (): Datos => ({
  sesion: {
    inicio: "2027-05-28T18:30",
    zona: "America/Mexico_City",
    duracion: 90,
    titulo: "Mesa redonda de IA en testing",
    subtitulo: "Qué funciona y qué no",
    descripcion: "Debate con **siete** personas.",
    modalidad: "hibrido",
    idioma: "es",
    lugar: { nombre: "Campus", ciudad: "CDMX", pais: "MX" },
    etiquetas: ["ia", "automatizacion"],
    enlaces: [{ tipo: "registro", url: "https://www.meetup.com/x/events/1" }],
  },
  ponentes: [
    {
      tipo: "nueva",
      nombre: "Ana García",
      empresa: "ACME",
      rol: "QA Lead",
      bio: "Lleva 10 años probando cosas.",
      imagen: "https://github.com/user-attachments/assets/abc",
      enlaces: [{ tipo: "linkedin", url: "https://www.linkedin.com/in/ana" }],
    },
    { tipo: "existente", id: "luis-perez", nombre: "Luis Pérez" },
  ],
  comunidad: {
    tipo: "nueva",
    nombre: "QA México",
    bio: "Comunidad de testing.",
    imagen: "https://example.org/logo.svg",
  },
  etiquetas_sugeridas: ["Testing de datos"],
  comentarios: "Somos siete: faltan Eva, Marta, Juan, Lola y Pablo.",
  privado: { email: "contacto@example.org" },
});

function rutas(datos: unknown): string[] {
  return validarEsquema("solicitud", datos).map((e) => e.ruta).sort();
}

Deno.test("solicitudes válidas no dan errores", async (t) => {
  const validas: [string, Datos][] = [
    ["mínima: remota, ponente existente, a título personal", minima()],
    ["completa: híbrida, comunidad nueva, privado y sugerencias", completa()],
    ["fecha fuera de junio (no se restringe)", {
      ...minima(),
      sesion: { ...(minima().sesion as Datos), inicio: "2027-07-02T19:00" },
    }],
    ["muchos ponentes (mesa redonda, sin máximo)", {
      ...minima(),
      ponentes: Array.from({ length: 12 }, (_, i) => ({
        tipo: "existente",
        nombre: `Persona ${i}`,
      })),
    }],
    ["comunidad existente por nombre", {
      ...minima(),
      comunidad: { tipo: "existente", nombre: "Madrid QA" },
    }],
  ];
  for (const [nombre, datos] of validas) {
    await t.step(
      nombre,
      () => assertEquals(validarEsquema("solicitud", datos), []),
    );
  }
});

Deno.test("solicitud: cada error se señala en su campo", async (t) => {
  const casos: [string, (s: Datos) => void, string[]][] = [
    ["sin sesión", (s) => delete s.sesion, ["sesion"]],
    ["sin ponentes", (s) => (s.ponentes = []), ["ponentes"]],
    ["la sesión no admite id (lo pone el conversor)", (s) => {
      (s.sesion as Datos).id = "x";
    }, ["sesion.id"]],
    ["la sesión no admite visible (siempre entra oculta)", (s) => {
      (s.sesion as Datos).visible = true;
    }, ["sesion.visible"]],
    ["la sesión no admite media (va después)", (s) => {
      (s.sesion as Datos).media = [];
    }, ["sesion.media"]],
    ["híbrida sin lugar", (s) => delete (s.sesion as Datos).lugar, [
      "sesion.lugar",
    ]],
    ["inicio con formato del formulario sin convertir", (s) => {
      (s.sesion as Datos).inicio = "28/05/2027 18:30";
    }, ["sesion.inicio"]],
    ["modalidad como la escribe el formulario", (s) => {
      (s.sesion as Datos).modalidad = "Ambas";
    }, ["sesion.modalidad"]],
    ["enlace de sesión con http", (s) => {
      (s.sesion as Datos).enlaces = [{ tipo: "registro", url: "http://x.org" }];
    }, ["sesion.enlaces[0].url"]],
    ["ponente sin tipo", (s) => {
      delete (s.ponentes as Datos[])[1].tipo;
    }, ["ponentes[1].tipo"]],
    ["ponente con tipo desconocido: solo ese error", (s) => {
      (s.ponentes as Datos[])[1].tipo = "otra";
    }, ["ponentes[1].tipo"]],
    ["ponente nuevo sin bio ni imagen", (s) => {
      const p = (s.ponentes as Datos[])[0];
      delete p.bio;
      delete p.imagen;
    }, ["ponentes[0].bio", "ponentes[0].imagen"]],
    ["ponente nuevo con imagen como ruta del repo", (s) => {
      (s.ponentes as Datos[])[0].imagen = "/files/personas/ana.webp";
    }, ["ponentes[0].imagen"]],
    ["ponente nuevo con id (lo genera el conversor)", (s) => {
      (s.ponentes as Datos[])[0].id = "ana-garcia";
    }, ["ponentes[0].id"]],
    ["ponente existente sin nombre", (s) => {
      delete (s.ponentes as Datos[])[1].nombre;
    }, ["ponentes[1].nombre"]],
    ["ponente existente con datos de nuevo", (s) => {
      (s.ponentes as Datos[])[1].bio = "x";
    }, ["ponentes[1].bio"]],
    ["ponente existente con id mal formado", (s) => {
      (s.ponentes as Datos[])[1].id = "Luis Pérez";
    }, ["ponentes[1].id"]],
    ["comunidad nueva sin logo", (s) => {
      delete (s.comunidad as Datos).imagen;
    }, ["comunidad.imagen"]],
    ["privado con otro dato además del email", (s) => {
      (s.privado as Datos).necesidades = "ayuda";
    }, ["privado.necesidades"]],
    ["privado sin email", (s) => (s.privado = {}), ["privado.email"]],
    ["email mal escrito", (s) => {
      (s.privado as Datos).email = "contacto@example";
    }, ["privado.email"]],
    ["más de 5 etiquetas sugeridas", (s) => {
      s.etiquetas_sugeridas = ["a", "b", "c", "d", "e", "f"];
    }, ["etiquetas_sugeridas"]],
    ["campo desconocido en la raíz", (s) => (s.sesiones = []), ["sesiones"]],
  ];
  for (const [nombre, romper, esperado] of casos) {
    await t.step(nombre, () => {
      const s = completa();
      romper(s);
      assertEquals(rutas(s), esperado);
    });
  }
});

Deno.test("solicitud: los mensajes de formato son los mismos que en C1", () => {
  const s = minima();
  (s.sesion as Datos).zona = "+02:00";
  assertEquals(validarEsquema("solicitud", s), [{
    ruta: "sesion.zona",
    mensaje: "no tiene el formato esperado: zona IANA, p. ej. Europe/Madrid",
  }]);
});
