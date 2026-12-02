/**
 * Tipos de los datos de la edición (contrato C1), tal como quedan después de pasar el
 * esquema (schema/*.schema.json). La fuente de verdad son los esquemas; esto es su
 * reflejo en TypeScript para el código que los usa.
 */

export type TipoEnlace =
  | "registro"
  | "meetup"
  | "streaming"
  | "web"
  | "linkedin"
  | "x"
  | "github"
  | "youtube"
  | "mastodon"
  | "bluesky"
  | "email"
  | "otro";

export interface Enlace {
  tipo: TipoEnlace;
  url: string;
  texto?: string;
}

export interface Lugar {
  nombre: string;
  ciudad: string;
  pais: string;
  direccion?: string;
  url?: string;
}

export interface Media {
  tipo: "video" | "blog" | "podcast" | "otro";
  url: string;
  titulo?: string;
}

export interface Material {
  tipo: "slides" | "foto" | "captura";
  url?: string;
  fichero?: string;
  titulo?: string;
}

export interface Sesion {
  id: string;
  visible: boolean;
  inicio: string;
  zona: string;
  duracion?: number;
  titulo: string;
  subtitulo?: string;
  descripcion: string;
  modalidad: "presencial" | "remoto" | "hibrido";
  idioma: string;
  lugar?: Lugar;
  etiquetas?: string[];
  enlaces?: Enlace[];
  media?: Media[];
  material?: Material[];
  ponentes: string[];
  comunidades?: string[];
}

/** Persona o comunidad: mismos campos. */
export interface Perfil {
  id: string;
  visible: boolean;
  nombre: string;
  empresa?: string;
  rol?: string;
  bio: string;
  imagen: string;
  enlaces?: Enlace[];
}

export interface Etiqueta {
  id: string;
  nombre: string;
}
