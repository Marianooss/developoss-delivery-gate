#!/usr/bin/env node
/**
 * DevelopOss AI Search & GEO Report Generator (v1.0.0)
 * Renders from geo_audit.mjs JSON output:
 *  1. Executive Print-Ready HTML Report (EN or ES) with SVG Score Gauge, AI Bot Access Matrix,
 *     JSON-LD & SSR Health, Prioritized Fixes, and Copy-Paste /llms.txt + JSON-LD Appendix.
 *  2. 1-Page Cold-Outreach Teaser Snapshot HTML (--card) sized 1200x760 for PNG outreach attachments.
 *  3. Ready-to-deploy starter llms.txt & schema-jsonld.html files (--emit-starters).
 *
 * Usage:
 *   node generate_geo_report.mjs --input="geo.json" --out-dir="./out" --lang=en [--client="Acme"] [--logo="path.png"] [--card] [--emit-starters]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) out[a.slice(2, eq)] = a.slice(eq + 1);
    else {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) { out[key] = next; i++; }
      else out[key] = true;
    }
  }
  return out;
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadLogoDataUri(logoPath) {
  if (!logoPath || !existsSync(logoPath)) return "";
  const ext = extname(logoPath).toLowerCase().replace(".", "") || "png";
  const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`;
  const b64 = readFileSync(logoPath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

const I18N = {
  en: {
    subtitle: "AI Search & GEO Readiness Audit (ChatGPT, Perplexity, Claude & Gemini)",
    badge: "READ-ONLY PUBLIC URL DIAGNOSTIC — Zero website code was modified",
    preparedFor: "Prepared for",
    website: "Website",
    date: "Date",
    verdictLabel: "AI Search Visibility Verdict",
    verdictDesc: {
      "AI-READY": "Strong technical foundation for AI search crawlers and entity citations.",
      PARTIAL: "Discoverable in part, but missing key AI readiness standards (/llms.txt, structured data, or crawler signals).",
      INVISIBLE: "Critical crawlability or AI bot blockers detected. Generative search engines struggle to cite this site."
    },
    scoreLabel: "GEO Readiness Score",
    botsTitle: "AI Search Crawler Access Matrix (robots.txt & Core Standards)",
    healthTitle: "Structured Data (JSON-LD) & Renderability Signals",
    findingsTitle: "Prioritized GEO Gaps & Copy-Paste Fixes",
    noFindings: "No blocking technical GEO gaps detected in this automated public-URL pass.",
    colSeverity: "Priority",
    colFinding: "Finding & Evidence",
    colImpact: "AI Visibility Impact",
    colAction: "Copy-Paste Fix for Developer",
    appendixTitle: "Ready-to-Deploy Starter Artifacts (Copy-Paste)",
    llmsStarterTitle: "Starter /llms.txt (Place at Domain Root)",
    jsonLdStarterTitle: "Starter JSON-LD Schema (Place inside <head>)",
    scopeTitle: "Scope & Next Step (Standard / Premium Benchmark)",
    scopeText: "This automated pass verifies public technical crawlability, robots.txt AI-bot access, /llms.txt compliance, XML sitemap health, SSR visibility, and JSON-LD entity schemas without touching your codebase. Live 4-engine prompt citation testing (ChatGPT Search, Perplexity, Claude, Google AI Overviews) and competitor citation benchmarking are delivered in the Standard & Premium GEO packages.",
    footer: "Prepared by DevelopOss — Solutions Architecture & AI Search Readiness · developoss.com",
    allowed: "ALLOWED",
    blocked: "BLOCKED",
    present: "PRESENT",
    missing: "MISSING",
    cardKicker: "FREE 1-PAGE AI SEARCH DIAGNOSTIC SNAPSHOT",
    cardCta: "Want the full bilingual PDF + ready-to-deploy /llms.txt & JSON-LD Schema + 4-engine citation benchmark in 48h? Reply to this message or visit developoss.com/en/agents-os"
  },
  es: {
    subtitle: "Auditoría de Visibilidad en Buscadores de IA y GEO (ChatGPT, Perplexity, Claude y Gemini)",
    badge: "DIAGNÓSTICO DE SOLO LECTURA POR URL PÚBLICA — No se modificó tu web",
    preparedFor: "Preparado para",
    website: "Sitio Web",
    date: "Fecha",
    verdictLabel: "Dictamen de Visibilidad en Buscadores de IA",
    verdictDesc: {
      "AI-READY": "Base técnica sólida para crawlers de IA y citación de entidad en respuestas generativas.",
      PARTIAL: "Visible parcialmente, pero faltan estándares clave de IA (/llms.txt, datos estructurados JSON-LD o señales de descubrimiento).",
      INVISIBLE: "Se detectaron bloqueos críticos de rastreo o visibilidad. Los motores de IA tienen serias dificultades para citar este sitio."
    },
    scoreLabel: "Puntaje de Preparación GEO",
    botsTitle: "Matriz de Acceso para Bots de IA (robots.txt y Estándares Clave)",
    healthTitle: "Datos Estructurados (JSON-LD) y Renderizado para Crawlers",
    findingsTitle: "Brechas Priorizadas y Correcciones Listas para Copiar",
    noFindings: "No se detectaron brechas técnicas bloqueantes en este escaneo de URL pública.",
    colSeverity: "Prioridad",
    colFinding: "Hallazgo y Evidencia",
    colImpact: "Impacto en Visibilidad IA",
    colAction: "Corrección Lista para tu Dev",
    appendixTitle: "Archivos Iniciales Listos para Subir (Copiar y Pegar)",
    llmsStarterTitle: "Borrador /llms.txt (Subir en la raíz del dominio)",
    jsonLdStarterTitle: "Borrador JSON-LD Schema (Insertar en <head>)",
    scopeTitle: "Alcance y Siguiente Paso (Benchmark en 4 Motores de IA)",
    scopeText: "Este diagnóstico verifica de forma estrictamente solo lectura la rastreabilidad pública, permisos para bots de IA en robots.txt, estándar /llms.txt, sitemap XML, renderizado SSR y esquemas JSON-LD sin tocar tu código. Las pruebas en vivo de citación en ChatGPT Search, Perplexity, Claude y Google AI Overviews junto con la comparativa frente a competidores se incluyen en los paquetes Standard y Premium.",
    footer: "Elaborado por DevelopOss — Arquitectura de Soluciones y Preparación para Buscadores de IA · developoss.com",
    allowed: "PERMITIDO",
    blocked: "BLOQUEADO",
    present: "OK",
    missing: "FALTA",
    cardKicker: "DIAGNÓSTICO GRATUITO DE VISIBILIDAD EN IA (1 PÁGINA)",
    cardCta: "¿Querés el reporte completo + /llms.txt y JSON-LD listos para subir + prueba real en ChatGPT/Perplexity en 48 h? Respondé este mensaje o visitá developoss.com/agents-os"
  }
};

const ES_FINDING_MAP = {
  WAF_BOT_CHALLENGE: {
    title: "La home devolvió desafío de WAF / protección antibots ante consulta HTTP",
    impact: "Reglas de WAF demasiado estrictas pueden bloquear accidentalmente a bots legítimos de IA (OAI-SearchBot, PerplexityBot, ClaudeBot).",
    action: "Verificar en Cloudflare/WAF que los bots verificados de buscadores de IA estén en la lista permitida."
  },
  SITE_UNREACHABLE: {
    title: "La página principal devolvió error HTTP o superó el tiempo de espera",
    impact: "Los crawlers de buscadores de IA no pueden leer ni indexar el sitio.",
    action: "Verificar DNS, certificado TLS, reglas de firewall/WAF y disponibilidad del servidor."
  },
  ROBOTS_MISSING: {
    title: "Archivo /robots.txt ausente o inválido",
    impact: "Los bots de IA no encuentran una política explícita de acceso ni la ruta al sitemap.",
    action: "Publicar un /robots.txt limpio permitiendo OAI-SearchBot, PerplexityBot y Claude-SearchBot con la línea Sitemap."
  },
  SITEMAP_MISSING: {
    title: "Falta /sitemap.xml válido",
    impact: "Los motores de IA no descubren páginas internas de servicios, precios ni preguntas frecuentes.",
    action: "Generar un /sitemap.xml válido con todas las URLs canónicas públicas y referenciarlo en /robots.txt."
  },
  LLMS_TXT_MISSING: {
    title: "No existe /llms.txt en la raíz del dominio",
    impact: "Los agentes y crawlers de IA no tienen un índice estructurado en Markdown de tu propuesta, servicios y URLs clave.",
    action: "Subir el archivo /llms.txt en la raíz del dominio resumiendo marca, servicios y enlaces canónicos."
  },
  LLMS_TXT_INCOMPLETE: {
    title: "/llms.txt existe pero no cumple la estructura Markdown recomendada",
    impact: "Sin encabezado H1 y enlaces Markdown estructurados, los parsers de IA extraen contexto con menor confianza.",
    action: "Estructurar /llms.txt con # Nombre de Marca, resumen con > y lista de enlaces [Título](URL)."
  },
  SPA_EMPTY_HTML: {
    title: "La home entrega un contenedor SPA vacío (< 60 palabras visibles en HTML crudo)",
    impact: "Varios crawlers de IA no ejecutan JavaScript pesado: tu sitio se ve prácticamente en blanco.",
    action: "Activar SSR (Server-Side Rendering) o generación estática (SSG) para las páginas públicas."
  },
  THIN_HOMEPAGE_CONTENT: {
    title: "Poco texto factual extraíble en la home (< 120 palabras)",
    impact: "Los motores generativos priorizan páginas con definiciones claras de entidad, oferta y respuestas directas.",
    action: "Sumar bloques concisos explicando a quién ayudás, servicios exactos y 3–5 FAQs reales."
  },
  JSONLD_SYNTAX_ERROR: {
    title: "Error de sintaxis JSON dentro de <script type=\"application/ld+json\">",
    impact: "Los parsers de búsqueda e IA descartan en silencio los bloques JSON-LD malformados.",
    action: "Validar y corregir la sintaxis del JSON-LD con el validador oficial de Schema.org."
  },
  JSONLD_MISSING: {
    title: "Sin datos estructurados JSON-LD en la página principal",
    impact: "Los modelos de IA deben adivinar tu identidad, servicios y ubicación desde HTML crudo en vez de leer hechos verificados.",
    action: "Agregar bloques JSON-LD de Organization, WebSite y Service/Product dentro de <head>."
  },
  JSONLD_NO_ORG: {
    title: "Falta esquema JSON-LD de Organization / LocalBusiness",
    impact: "Debilita el reconocimiento de marca en ChatGPT, Perplexity y Google Knowledge Graph.",
    action: "Incorporar esquema Organization/LocalBusiness con URL oficial, logo y perfiles sociales (sameAs)."
  },
  JSONLD_NO_OFFER_OR_FAQ: {
    title: "Falta esquema JSON-LD de Product/Service o FAQPage",
    impact: "Reduce la probabilidad de ser citado cuando un comprador pide recomendaciones o comparativas en IA.",
    action: "Agregar esquemas Service/Product/SoftwareApplication y FAQPage en las páginas comerciales."
  },
  META_INCOMPLETE: {
    title: "Falta etiqueta <title> o <meta name=\"description\">",
    impact: "Las citas y previsualizaciones en buscadores de IA pierden claridad de posicionamiento.",
    action: "Definir un <title> claro (50–60 caracteres) y una meta description factual (140–160 caracteres)."
  },
  CANONICAL_MISSING: {
    title: "Falta etiqueta rel=\"canonical\"",
    impact: "Las variantes de URL (www, parámetros) diluyen la autoridad de la entidad ante los crawlers.",
    action: "Agregar <link rel=\"canonical\" href=\"...\" /> dentro de <head>."
  },
  H1_MISSING: {
    title: "No se detectó encabezado <h1> en el HTML inicial",
    impact: "La jerarquía temática principal queda ambigua para los parsers automáticos.",
    action: "Incluir un único <h1> claro que declare qué hace la empresa en lenguaje directo."
  }
};

function localizeFinding(f, lang) {
  if (lang !== "es") return f;
  if (f.id.startsWith("BOT_BLOCKED_")) {
    const bot = f.title.split(" ")[0];
    if (f.id === "BOT_BLOCKED_GPTBOT") {
      return {
        ...f,
        title: "GPTBot (OpenAI) está bloqueado en robots.txt",
        impact: "Reduce presencia en modelos base futuros de OpenAI (mantené OAI-SearchBot abierto si bloqueás entrenamiento a propósito).",
        action: "Confirmar si el bloqueo de GPTBot es intencional; mantener OAI-SearchBot explícitamente permitido en /robots.txt."
      };
    }
    return {
      ...f,
      title: `${bot} está bloqueado en robots.txt`,
      impact: `Este motor de IA no puede rastrear ni citar tu sitio en respuestas en vivo.`,
      action: `Agregar una regla explícita Allow: / para ${bot} en /robots.txt.`
    };
  }
  const m = ES_FINDING_MAP[f.id];
  return m ? { ...f, title: m.title, impact: m.impact, action: m.action } : f;
}

function verdictPalette(verdict) {
  if (verdict === "AI-READY") return { bg: "#ecfdf5", border: "#a7f3d0", color: "#065f46", ring: "#059669" };
  if (verdict === "PARTIAL") return { bg: "#fffbeb", border: "#fde68a", color: "#92400e", ring: "#d97706" };
  return { bg: "#fef2f2", border: "#fecaca", color: "#991b1b", ring: "#dc2626" };
}

function renderScoreGaugeSvg(score, color) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, score)) / 100) * c;
  return `<svg width="96" height="96" viewBox="0 0 96 96" aria-label="Score ${score}">
    <circle cx="48" cy="48" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="9"/>
    <circle cx="48" cy="48" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 48 48)"/>
    <text x="48" y="53" text-anchor="middle" font-size="22" font-weight="800" fill="#0f172a">${score}</text>
    <text x="48" y="67" text-anchor="middle" font-size="9" font-weight="600" fill="#64748b">/ 100</text>
  </svg>`;
}

export function renderGeoHtml(report, opts = {}) {
  const lang = opts.lang === "es" ? "es" : "en";
  const t = I18N[lang];
  const client = opts.client || report.target.host;
  const dateStr = opts.date || report.scannedAt.slice(0, 10);
  const logoUri = loadLogoDataUri(opts.logo);
  const pal = verdictPalette(report.verdict);

  const botChips = report.checks.aiBots.map((b) => `
    <div class="bot-card ${b.allowed ? "ok" : "bad"}">
      <div class="bot-name">${esc(b.name)}</div>
      <div class="bot-eng">${esc(b.engine)}</div>
      <span class="pill ${b.allowed ? "pill-ok" : "pill-bad"}">${b.allowed ? t.allowed : t.blocked}</span>
    </div>`).join("");

  const stdChips = [
    ["/robots.txt", report.checks.robotsTxt.present],
    ["/llms.txt", report.checks.llmsTxt.present],
    ["/llms-full.txt", report.checks.llmsFullTxt.present],
    [`/sitemap.xml (${report.checks.sitemap.urlCount})`, report.checks.sitemap.valid],
    [`JSON-LD (${report.checks.homepage.jsonLdCount})`, report.checks.homepage.jsonLdCount > 0],
    ["Organization Schema", report.checks.homepage.hasOrgSchema],
    ["Product/Service Schema", report.checks.homepage.hasOfferSchema],
    ["FAQPage Schema", report.checks.homepage.hasFaqSchema],
    [`SSR Text (${report.checks.homepage.wordCount}w)`, !report.checks.homepage.isEmptySpaShell],
    ["Canonical Tag", Boolean(report.checks.homepage.canonical)]
  ].map(([label, ok]) => `<span class="chip ${ok ? "chip-ok" : "chip-miss"}">${ok ? t.present : t.missing} · ${esc(label)}</span>`).join("");

  const rows = report.findings.length
    ? report.findings.map((raw) => {
        const f = localizeFinding(raw, lang);
        const sevClass = f.severity === "CRITICAL" ? "sev-crit" : f.severity === "HIGH" ? "sev-high" : "sev-med";
        return `<tr>
          <td><span class="sev ${sevClass}">${esc(f.severity)}</span></td>
          <td>
            <div class="f-title">${esc(f.title)}</div>
            <div class="f-ev"><code>${esc(f.evidence)}</code></div>
          </td>
          <td>${esc(f.impact)}</td>
          <td>
            <div>${esc(f.action)}</div>
            ${f.fixSnippet ? `<pre class="fix-code">${esc(f.fixSnippet)}</pre>` : ""}
          </td>
        </tr>`;
      }).join("")
    : `<tr><td colspan="4" style="text-align:center;color:#065f46;font-weight:600;padding:18px;">${esc(t.noFindings)}</td></tr>`;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>DevelopOss GEO Audit — ${esc(client)}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; line-height: 1.48; font-size: 13px; }
  .wrap { max-width: 920px; margin: 0 auto; }
  .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 16px; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { width: 42px; height: 42px; object-fit: contain; }
  .brand-name { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
  .brand-sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
  .meta { text-align: right; font-size: 11.5px; color: #334155; }
  .meta strong { color: #0f172a; }
  .badge { display: inline-block; background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; font-size: 10.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; margin-bottom: 14px; letter-spacing: 0.03em; }
  .verdict { display: flex; justify-content: space-between; align-items: center; gap: 18px; padding: 16px 20px; border-radius: 12px; background: ${pal.bg}; border: 1.5px solid ${pal.border}; margin-bottom: 18px; break-inside: avoid; }
  .v-left { flex: 1; }
  .v-kicker { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: ${pal.color}; }
  .v-tag { font-size: 26px; font-weight: 900; color: ${pal.color}; letter-spacing: -0.02em; margin: 2px 0 4px; white-space: nowrap; }
  .v-desc { font-size: 12.5px; color: #334155; }
  .v-right { text-align: center; flex-shrink: 0; }
  .v-score-lbl { font-size: 10px; font-weight: 700; color: #475569; text-transform: uppercase; margin-top: 2px; }
  h2 { font-size: 14.5px; font-weight: 800; color: #0f172a; margin: 20px 0 10px; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0; break-after: avoid; page-break-after: avoid; }
  .bot-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 14px; break-inside: avoid; }
  .bot-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 9px 11px; background: #f8fafc; }
  .bot-card.bad { background: #fef2f2; border-color: #fecaca; }
  .bot-name { font-weight: 700; font-size: 12px; color: #0f172a; }
  .bot-eng { font-size: 10.5px; color: #64748b; margin-bottom: 5px; }
  .pill { display: inline-block; font-size: 9.5px; font-weight: 800; padding: 2px 7px; border-radius: 999px; }
  .pill-ok { background: #dcfce7; color: #166534; }
  .pill-bad { background: #fee2e2; color: #991b1b; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; break-inside: avoid; }
  .chip { font-size: 10.5px; font-weight: 700; padding: 4px 9px; border-radius: 6px; border: 1px solid; }
  .chip-ok { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
  .chip-miss { background: #fff1f2; color: #9f1239; border-color: #fecdd3; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 12px; }
  th { text-align: left; background: #f1f5f9; color: #334155; font-weight: 700; padding: 8px 9px; border-bottom: 2px solid #cbd5e1; font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; }
  td { padding: 9px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  .sev { display: inline-block; font-size: 10px; font-weight: 800; padding: 3px 7px; border-radius: 5px; white-space: nowrap; }
  .sev-crit { background: #fee2e2; color: #991b1b; }
  .sev-high { background: #ffedd5; color: #9a3412; }
  .sev-med { background: #fef9c3; color: #854d0e; }
  .f-title { font-weight: 700; color: #0f172a; margin-bottom: 3px; }
  .f-ev code { font-size: 10.5px; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; color: #334155; word-break: break-all; display: inline-block; }
  .fix-code { margin: 6px 0 0; background: #ecfdf5; border: 1px solid #a7f3d0; color: #064e3b; padding: 7px 9px; border-radius: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; white-space: pre-wrap; word-break: break-word; }
  .appendix-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 11px 13px; margin-bottom: 12px; break-inside: avoid; }
  .appendix-box h3 { margin: 0 0 6px; font-size: 12px; color: #0f172a; }
  .appendix-box pre { margin: 0; background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 6px; font-size: 10px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Consolas, monospace; }
  .scope { background: #f8fafc; border-left: 4px solid #0284c7; padding: 11px 14px; border-radius: 0 8px 8px 0; font-size: 11.5px; color: #334155; break-inside: avoid; margin-top: 14px; }
  .scope strong { color: #0f172a; display: block; margin-bottom: 3px; }
  .ftr { margin-top: 18px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10.5px; color: #64748b; text-align: center; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hdr">
    <div class="brand">
      ${logoUri ? `<img src="${logoUri}" alt="DevelopOss" />` : ""}
      <div>
        <div class="brand-name">DevelopOss</div>
        <div class="brand-sub">${esc(t.subtitle)}</div>
      </div>
    </div>
    <div class="meta">
      <div>${esc(t.preparedFor)}: <strong>${esc(client)}</strong></div>
      <div>${esc(t.website)}: <strong>${esc(report.target.origin)}</strong></div>
      <div>${esc(t.date)}: <strong>${esc(dateStr)}</strong></div>
    </div>
  </div>

  <div class="badge">${esc(t.badge)}</div>

  <div class="verdict">
    <div class="v-left">
      <div class="v-kicker">${esc(t.verdictLabel)}</div>
      <div class="v-tag">${esc(report.verdict)}</div>
      <div class="v-desc">${esc(t.verdictDesc[report.verdict] || "")}</div>
    </div>
    <div class="v-right">
      ${renderScoreGaugeSvg(report.score, pal.ring)}
      <div class="v-score-lbl">${esc(t.scoreLabel)}</div>
    </div>
  </div>

  <h2>${esc(t.botsTitle)}</h2>
  <div class="bot-grid">${botChips}</div>

  <h2>${esc(t.healthTitle)}</h2>
  <div class="chips">${stdChips}</div>

  <h2>${esc(t.findingsTitle)}</h2>
  <table>
    <thead>
      <tr>
        <th style="width:11%;">${esc(t.colSeverity)}</th>
        <th style="width:30%;">${esc(t.colFinding)}</th>
        <th style="width:26%;">${esc(t.colImpact)}</th>
        <th style="width:33%;">${esc(t.colAction)}</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>

  <h2>${esc(t.appendixTitle)}</h2>
  <div class="appendix-box">
    <h3>${esc(t.llmsStarterTitle)}</h3>
    <pre>${esc(report.starters.llmsTxt)}</pre>
  </div>
  <div class="appendix-box">
    <h3>${esc(t.jsonLdStarterTitle)}</h3>
    <pre>${esc(`<script type="application/ld+json">\n${report.starters.jsonLd}\n</script>`)}</pre>
  </div>

  <div class="scope">
    <strong>${esc(t.scopeTitle)}</strong>
    ${esc(t.scopeText)}
  </div>
  <div class="ftr">${esc(t.footer)}</div>
</div>
</body>
</html>`;
}

export function renderOutreachCardHtml(report, opts = {}) {
  const lang = opts.lang === "es" ? "es" : "en";
  const t = I18N[lang];
  const logoUri = loadLogoDataUri(opts.logo);
  const pal = verdictPalette(report.verdict);
  const topFindings = report.findings.slice(0, 3).map((raw) => localizeFinding(raw, lang));

  const botPills = report.checks.aiBots.slice(0, 5).map((b) =>
    `<span class="b-pill ${b.allowed ? "b-ok" : "b-bad"}">${b.allowed ? "✓" : "✕"} ${esc(b.name)}</span>`
  ).join("");

  const stdPills = [
    ["/llms.txt", report.checks.llmsTxt.present],
    ["JSON-LD", report.checks.homepage.jsonLdCount > 0],
    ["Sitemap", report.checks.sitemap.valid],
    ["SSR HTML", !report.checks.homepage.isEmptySpaShell]
  ].map(([k, ok]) => `<span class="b-pill ${ok ? "b-ok" : "b-bad"}">${ok ? "✓" : "✕"} ${esc(k)}</span>`).join("");

  const findingItems = topFindings.length
    ? topFindings.map((f) => `
      <div class="item">
        <span class="tag ${f.severity === "CRITICAL" ? "t-crit" : f.severity === "HIGH" ? "t-high" : "t-med"}">${esc(f.severity)}</span>
        <div>
          <div class="i-title">${esc(f.title)}</div>
          <div class="i-ev">${esc(String(f.evidence || "").slice(0, 110))}</div>
        </div>
      </div>`).join("")
    : `<div class="item"><span class="tag t-ok">OK</span><div><div class="i-title">${esc(t.noFindings)}</div></div></div>`;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1200px; height: 760px; overflow: hidden; background: linear-gradient(135deg, #07131d 0%, #0d1f2d 55%, #091826 100%); color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif; padding: 36px 44px; display: flex; flex-direction: column; justify-content: space-between; }
  .top { display: flex; justify-content: space-between; align-items: center; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { width: 40px; height: 40px; object-fit: contain; }
  .brand-t { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
  .kicker { font-size: 12px; font-weight: 700; color: #38bdf8; letter-spacing: 0.08em; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.3); padding: 6px 14px; border-radius: 999px; }
  .hero { display: flex; justify-content: space-between; align-items: center; background: rgba(15,23,42,0.85); border: 1.5px solid rgba(148,163,184,0.22); border-radius: 16px; padding: 22px 28px; margin: 16px 0; }
  .domain { font-size: 32px; font-weight: 900; letter-spacing: -0.02em; margin-bottom: 6px; color: #fff; }
  .verdict-row { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
  .v-badge { font-size: 16px; font-weight: 900; padding: 5px 14px; border-radius: 8px; background: ${pal.bg}; color: ${pal.color}; border: 1px solid ${pal.border}; }
  .v-sub { font-size: 14px; color: #cbd5e1; max-width: 720px; }
  .score-box { text-align: center; background: #fff; border-radius: 14px; padding: 10px 14px; min-width: 128px; }
  .pills { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .b-pill { font-size: 12px; font-weight: 700; padding: 5px 11px; border-radius: 8px; }
  .b-ok { background: rgba(16,185,129,0.16); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.35); }
  .b-bad { background: rgba(239,68,68,0.18); color: #fca5a5; border: 1px solid rgba(239,68,68,0.4); }
  .list { display: flex; flex-direction: column; gap: 10px; flex: 1; }
  .item { display: flex; align-items: flex-start; gap: 12px; background: rgba(15,23,42,0.72); border: 1px solid rgba(148,163,184,0.18); border-radius: 10px; padding: 11px 16px; }
  .tag { font-size: 11px; font-weight: 800; padding: 4px 9px; border-radius: 6px; min-width: 78px; text-align: center; margin-top: 2px; }
  .t-crit { background: #dc2626; color: #fff; }
  .t-high { background: #ea580c; color: #fff; }
  .t-med { background: #ca8a04; color: #fff; }
  .t-ok { background: #059669; color: #fff; }
  .i-title { font-size: 15px; font-weight: 700; color: #f8fafc; }
  .i-ev { font-size: 12px; color: #94a3b8; margin-top: 2px; font-family: ui-monospace, Consolas, monospace; }
  .cta { margin-top: 14px; padding: 13px 18px; border-radius: 10px; background: rgba(14,165,233,0.14); border: 1px solid rgba(56,189,248,0.35); font-size: 13.5px; color: #e0f2fe; font-weight: 600; display: flex; justify-content: space-between; align-items: center; }
</style>
</head>
<body>
  <div class="top">
    <div class="brand">
      ${logoUri ? `<img src="${logoUri}" alt="DevelopOss" />` : ""}
      <div class="brand-t">DevelopOss · AI Search &amp; GEO Audit</div>
    </div>
    <div class="kicker">${esc(t.cardKicker)}</div>
  </div>

  <div class="hero">
    <div>
      <div class="domain">${esc(report.target.host)}</div>
      <div class="verdict-row">
        <span class="v-badge">${esc(report.verdict)}</span>
        <span class="v-sub">${esc(t.verdictDesc[report.verdict] || "")}</span>
      </div>
    </div>
    <div class="score-box">${renderScoreGaugeSvg(report.score, pal.ring)}</div>
  </div>

  <div class="pills">${stdPills}${botPills}</div>
  <div class="list">${findingItems}</div>

  <div class="cta">
    <span>${esc(t.cardCta)}</span>
  </div>
</body>
</html>`;
}

// CLI execution
const isDirectRun = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (isDirectRun) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args["out-dir"]) {
    console.error('Usage: node generate_geo_report.mjs --input="geo.json" --out-dir="./out" --lang=en [--client="Acme"] [--logo="logo.png"] [--card] [--emit-starters]');
    process.exit(2);
  }
  const report = JSON.parse(readFileSync(resolve(args.input), "utf8"));
  const outDir = resolve(args["out-dir"]);
  mkdirSync(outDir, { recursive: true });
  const lang = args.lang === "es" ? "es" : "en";
  const prefix = args.prefix || `geo-report-${lang}`;

  const html = renderGeoHtml(report, { lang, client: args.client, logo: args.logo });
  const htmlPath = join(outDir, `${prefix}.html`);
  writeFileSync(htmlPath, html, "utf8");
  console.log(`Wrote ${htmlPath}`);

  if (args.card) {
    const cardHtml = renderOutreachCardHtml(report, { lang, logo: args.logo });
    const cardPath = join(outDir, `${prefix}-card.html`);
    writeFileSync(cardPath, cardHtml, "utf8");
    console.log(`Wrote ${cardPath}`);
  }

  if (args["emit-starters"]) {
    writeFileSync(join(outDir, "llms.txt"), report.starters.llmsTxt, "utf8");
    writeFileSync(join(outDir, "schema-jsonld.html"), `<script type="application/ld+json">\n${report.starters.jsonLd}\n</script>\n`, "utf8");
    console.log(`Wrote starter llms.txt and schema-jsonld.html in ${outDir}`);
  }
}
