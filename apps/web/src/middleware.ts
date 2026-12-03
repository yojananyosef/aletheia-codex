import { defineMiddleware } from "astro:middleware";
import { clientIp, consumeAuthRateLimit } from "./lib/auth/rate-limit";
import { createSupabaseServerClient, hasAuthCookie } from "./lib/auth/supabase";

const PRIVATE_PREFIXES = [
  "/cuenta",
  "/entrar",
  "/crear-cuenta",
  "/salir",
  "/auth",
  "/recuperar",
  "/restablecer",
];

// Variantes de lectura que no aportan contenido nuevo (el canonical apunta a la
// URL limpia). Los rastreadores las enumeraban y multiplicaban el tráfico.
const VARIANT_PARAMS = ["translit", "grammar", "gloss", "ai", "from", "to"];
const AI_BOT_PATTERN =
  /(?:ClaudeBot|GPTBot|CCBot|Bytespider|Amazonbot|Applebot-Extended|meta-externalagent|Google-Extended)/i;
// Crawlers de buscadores y herramientas que no necesitan las variantes: el
// canonical ya apunta a la URL limpia. Se redirigen para que no enumeren el
// laberinto de query strings.
const CRAWLER_PATTERN =
  /(?:bot|crawler|spider|slurp|archiver|scrapy|wget|curl|python-requests|go-http-client|java\/|libwww-perl|httpclient)/i;

function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function hasVariantParams(url: URL): boolean {
  return VARIANT_PARAMS.some((key) => url.searchParams.has(key));
}

export const onRequest = defineMiddleware(async (context, next) => {
  const userAgent = context.request.headers.get("user-agent") ?? "";
  const isAiBot = AI_BOT_PATTERN.test(userAgent);
  // El exportador estático pide las variantes de forma masiva desde una sola
  // IP para generar el espejo. Es una tarea de construcción, no tráfico de
  // usuarios: no debe chocar con el límite de variantes.
  const isStaticExport = process.env.STATIC_EXPORT === "1";
  // El robots.txt ya desautoriza a estos bots. Aplicarlo también en el borde
  // evita que un crawler que ignora robots.txt recorra los 1.449 capítulos
  // base, cada uno con su renderización SSR.
  if (!isStaticExport && isAiBot && context.url.pathname.startsWith("/read/")) {
    return new Response("Forbidden", {
      status: 403,
      headers: { "X-Robots-Tag": "noindex, nofollow" },
    });
  }
  if (!isStaticExport && hasVariantParams(context.url)) {
    if (isAiBot) {
      return new Response("Forbidden", {
        status: 403,
        headers: { "X-Robots-Tag": "noindex, nofollow" },
      });
    }
    if (CRAWLER_PATTERN.test(userAgent)) {
      const canonical = new URL(context.url.pathname, context.url.origin);
      return Response.redirect(canonical.href, 301);
    }
    // Límite específico para variantes: un humano no pide 40 combinaciones por
    // minuto; un crawler que enumera el laberinto sí. Si Upstash está
    // configurado, el límite es compartido entre instancias.
    const variantLimit = await consumeAuthRateLimit({
      scope: "read-variant",
      identifier: clientIp(context.request, context.clientAddress),
      limit: 40,
      windowSeconds: 60,
    });
    if (!variantLimit.allowed) {
      return new Response("Too Many Requests", {
        status: 429,
        headers: {
          "Retry-After": String(variantLimit.retryAfterSeconds),
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
  }

  context.locals.user = null;
  context.locals.supabase = null;

  if (process.env.STATIC_EXPORT !== "1") {
    const supabase = createSupabaseServerClient(
      context.request,
      context.cookies,
      context.url,
    );
    context.locals.supabase = supabase;
    if (supabase && hasAuthCookie(context.request)) {
      try {
        const { data, error } = await supabase.auth.getUser();
        context.locals.user = error ? null : data.user;
      } catch (error) {
        console.error(
          `[auth] no se pudo validar la sesión: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
  }

  const response = await next();

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (context.url.protocol === "https:") {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }

  if (isPrivatePath(context.url.pathname)) {
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  } else if (hasVariantParams(context.url)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
});
