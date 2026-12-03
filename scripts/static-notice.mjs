/**
 * Aviso para el espejo estático de Aletheia Codex.
 *
 * El export de GitHub Pages no puede ejecutar el asistente de IA ni las
 * cuentas (dependen del servidor SSR, Supabase y los servicios externos).
 * El aviso se inserta en todas las páginas de contenido para que la versión
 * publicada no parezca la aplicación completa.
 */
export const staticNoticeHtml = `<aside class="static-notice" data-static-notice role="note" aria-label="Versión estática de consulta"><div class="static-notice__inner"><strong>Versión estática de consulta.</strong><span>La lectura y el análisis morfológico están completos. El asistente de IA, las cuentas y el historial requieren el servidor completo, que está temporalmente en pausa.</span></div><style>.static-notice{background:#f6ead6;color:#4b2e1f;border-bottom:1px solid #d9c19c;font-size:.82rem;line-height:1.5}.static-notice__inner{max-width:72rem;margin:0 auto;padding:.55rem 1.25rem;display:flex;gap:.55rem;align-items:baseline;justify-content:center;text-align:center;flex-wrap:wrap}.static-notice strong{font-weight:600;letter-spacing:.01em}@media (prefers-color-scheme:dark){.static-notice{background:#2b2118;color:#f0d9c2;border-bottom-color:#4a3828}}</style></aside>`;

/**
 * Inserta el aviso justo después de `<body>` en páginas con contenido.
 * Las páginas de redirección (sin `<main>`) se dejan intactas.
 */
export function addStaticNotice(html) {
  if (html.includes("data-static-notice")) return html;
  if (!html.includes("<main")) return html;
  return html.replace(/<body([^>]*)>/, `<body$1>${staticNoticeHtml}`);
}
