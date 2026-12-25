/**
 * Validación de la forma de los ficheros de datos (contrato C1) con JSON Schema.
 *
 * Solo comprueba cada fichero por separado: campos, tipos, enums y patrones. Lo que
 * necesita ver varios ficheros (referencias, ids duplicados, imágenes) o saber cosas
 * del mundo real (que una fecha exista, que una zona IANA exista) lo hace validate.
 */
import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js";
import * as ajvI18nEs from "ajv-i18n/localize/es/index.js";

import comun from "../schema/comun.schema.json" with { type: "json" };
import sesion from "../schema/sesion.schema.json" with { type: "json" };
import persona from "../schema/persona.schema.json" with { type: "json" };
import comunidad from "../schema/comunidad.schema.json" with { type: "json" };
import etiquetas from "../schema/etiquetas.schema.json" with { type: "json" };
import solicitud from "../schema/solicitud.schema.json" with { type: "json" };

// ajv-i18n declara `export default` en sus tipos pero el JS es CommonJS
// (`module.exports = fn`): importado como espacio de nombres, la función está en `.default`.
const localizar = ajvI18nEs.default as unknown as (
  errores: ErrorObject[],
) => void;

export type Tipo =
  | "sesion"
  | "persona"
  | "comunidad"
  | "etiquetas"
  | "solicitud";

export interface ErrorEsquema {
  /** Dónde está el error dentro del fichero, p. ej. `enlaces[0].url`. */
  ruta: string;
  mensaje: string;
}

// allErrors: devolver todos los errores de una vez, no solo el primero, para que quien
// corrige el fichero lo arregle todo en una pasada.
// strict: falla al cargar si un esquema tiene una palabra clave desconocida o mal escrita.
// strictRequired desactivado: avisa de `required` en un `then` sin `properties` propias,
// que es justo como se escribe "lugar obligatorio si es presencial" (sesion.schema.json).
// verbose: cada error trae el subesquema donde falló, para leer su anotación `formato`.
const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictRequired: false,
  verbose: true,
});
// `formato` es una anotación propia: explica en lenguaje llano qué espera cada `pattern`
// (en vez de enseñar la expresión regular). Vive junto al patrón en el esquema, así que
// también la puede usar el formulario de alta (fase 2).
ajv.addVocabulary(["formato"]);
ajv.addSchema(comun);

const validadores = {
  sesion: ajv.compile(sesion),
  persona: ajv.compile(persona),
  comunidad: ajv.compile(comunidad),
  etiquetas: ajv.compile(etiquetas),
  // Después de sesion: la solicitud (C5) reutiliza sus campos con `$ref`.
  solicitud: ajv.compile(solicitud),
};

export function validarEsquema(tipo: Tipo, datos: unknown): ErrorEsquema[] {
  const validar = validadores[tipo];
  if (validar(datos)) return [];
  return formatear(validar.errors ?? []);
}

/** Convierte `/enlaces/0/url` en `enlaces[0].url`. */
function ruta(instancePath: string): string {
  if (!instancePath) return "(raíz)";
  return instancePath
    .slice(1)
    .split("/")
    .map((parte) => (/^\d+$/.test(parte) ? `[${parte}]` : `.${parte}`))
    .join("")
    .replace(/^\./, "");
}

function formatear(errores: ErrorObject[]): ErrorEsquema[] {
  // Traduce los mensajes de Ajv al castellano ("debe tener la propiedad requerida…").
  localizar(errores);

  const vistos = new Set<string>();
  const resultado: ErrorEsquema[] = [];

  for (const e of errores) {
    // `if` solo dice "no cumple el then/else": el error útil viene en otra entrada.
    if (e.keyword === "if") continue;
    // Dentro de un `oneOf` cada rama falla por separado ("falta url", "falta fichero");
    // basta con el mensaje del propio `oneOf`.
    if (e.schemaPath.includes("/oneOf/")) continue;

    let mensaje = e.message ?? "no es válido";
    let donde = ruta(e.instancePath);

    switch (e.keyword) {
      case "required":
        // Señalar el campo que falta, no el objeto que lo contiene.
        donde = donde === "(raíz)"
          ? e.params.missingProperty
          : `${donde}.${e.params.missingProperty}`;
        mensaje = "falta este campo obligatorio";
        break;
      case "additionalProperties":
        donde = donde === "(raíz)"
          ? e.params.additionalProperty
          : `${donde}.${e.params.additionalProperty}`;
        mensaje = "campo desconocido (¿mal escrito?)";
        break;
      case "enum":
        mensaje = `debe ser uno de: ${e.params.allowedValues.join(", ")}`;
        break;
      case "pattern":
        mensaje = `no tiene el formato esperado: ${
          e.parentSchema?.formato ?? "revisa el valor"
        }`;
        break;
      case "oneOf":
        mensaje = "debe llevar `url` o `fichero`, uno de los dos";
        break;
    }

    const clave = `${donde}|${mensaje}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    resultado.push({ ruta: donde, mensaje });
  }

  return resultado;
}
