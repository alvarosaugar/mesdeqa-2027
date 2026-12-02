import lume from "lume/mod.ts";
import top from "top/mod.ts";
import edicion from "./lib/plugin.ts";

const site = lume();

site.use(top());

// Agenda, ponentes y comunidades desde _data/ (lib/generador.ts) y manifiesto /sesiones.json
site.use(edicion());

// Ficheros del repo que no son parte de la web
site.ignore("README.md", "tests", "tools", "schema", "lib");

export default site;
