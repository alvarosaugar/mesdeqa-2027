/**
 * Tests de lib/texto.ts: la segunda barrera contra HTML en lo que pinta TOP (sus plantillas
 * no escapan y su markdown deja pasar HTML).
 */
import { assertEquals } from "@std/assert";
import { escaparHtml, escaparMarkdown, neutralizarHtml } from "../lib/texto.ts";

Deno.test("escaparHtml: texto plano y atributos", async (t) => {
  const casos: [string, string, string][] = [
    ["texto normal", "Performance moderno", "Performance moderno"],
    ["comparación", "a < b & c > d", "a &lt; b &amp; c &gt; d"],
    [
      "script",
      "<script>alert(1)</script>",
      "&lt;script&gt;alert(1)&lt;/script&gt;",
    ],
    [
      "comillas que romperían un atributo",
      'https://x.org/"onmouseover="alert(1)',
      "https://x.org/&quot;onmouseover=&quot;alert(1)",
    ],
    ["comilla simple", "O'Brien", "O&#39;Brien"],
    ["tildes y eñes intactas", "Señora Núñez", "Señora Núñez"],
  ];
  for (const [nombre, entrada, salida] of casos) {
    await t.step(nombre, () => assertEquals(escaparHtml(entrada), salida));
  }
});

Deno.test("escaparMarkdown: un nombre no puede convertirse en enlace o formato", () => {
  assertEquals(
    escaparMarkdown("[x](javascript:alert(1))"),
    "\\[x\\]\\(javascript:alert\\(1\\)\\)",
  );
  assertEquals(
    escaparMarkdown("**Campus** _Norte_"),
    "\\*\\*Campus\\*\\* \\_Norte\\_",
  );
  assertEquals(escaparMarkdown("Calle Mayor 1"), "Calle Mayor 1");
});

Deno.test("neutralizarHtml: el HTML se ve como texto, el markdown sigue funcionando", async (t) => {
  const casos: [string, string, string][] = [
    [
      "markdown normal intacto",
      "Hola **mundo** [web](https://x.org)",
      "Hola **mundo** [web](https://x.org)",
    ],
    [
      "script",
      "Hola <script>alert(1)</script>",
      "Hola &lt;script>alert(1)&lt;/script>",
    ],
    [
      "imagen con onerror",
      '<img src=x onerror="alert(1)">',
      '&lt;img src=x onerror="alert(1)">',
    ],
    ["comparación", "a < b", "a &lt; b"],
    ["autoenlace intacto", "Ver <https://x.org>", "Ver <https://x.org>"],
    ["código en línea intacto", "Usa `<div>` así", "Usa `<div>` así"],
    [
      "bloque de código intacto",
      "```\n<b>x</b>\n```\n<b>y</b>",
      "```\n<b>x</b>\n```\n&lt;b>y&lt;/b>",
    ],
  ];
  for (const [nombre, entrada, salida] of casos) {
    await t.step(nombre, () => assertEquals(neutralizarHtml(entrada), salida));
  }
});
