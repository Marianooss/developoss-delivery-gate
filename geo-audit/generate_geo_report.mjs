#!/usr/bin/env node
/**
 * DevelopOss AI Search & GEO Report Generator (v2.0.0 — 10/10 Executive Standard)
 * Renders from geo_audit.mjs v2.0 JSON output:
 *  1. Executive Print-Ready HTML Report (EN or ES):
 *     - SVG Score Gauge + Verdict Banner + 4 Executive KPI Cards
 *     - AI Crawler Access Matrix (separating Live AI Search Bots vs Training Crawlers)
 *     - Multi-Page Crawl & Citability Table (Page-by-Page HTTP, SSR words, H1, JSON-LD, Q&A)
 *     - Entity Authority & Trust Graph (sameAs, Organization, Service/Product, FAQPage)
 *     - 4-Engine AI Citation Benchmark Matrix (ChatGPT Search, Perplexity, Claude, Google AI Overviews)
 *       — honestly flagged if not run in automated-only pass (zero fabricated claims!)
 *     - Prioritized 30-Day Remediation Roadmap (Priority, Phase, Effort, Owner, Copy-Paste Fixes)
 *     - Production-Ready Appendix: Complete /llms.txt + Complete @graph JSON-LD (Org + sameAs + Service + FAQPage)
 *  2. 1-Page Cold-Outreach Teaser Card HTML (--card, 1200x760).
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
  return `data:${mime};base64,${readFileSync(logoPath).toString("base64")}`;
}

const I18N = {
  en: {
    subtitle: "AI Search & GEO Readiness Audit (ChatGPT Search, Perplexity, Claude & Google AI)",
    badge: "READ-ONLY MULTI-PAGE PUBLIC URL AUDIT — Zero website code was modified",
    preparedFor: "Prepared for",
    website: "Website",
    date: "Date",
    verdictLabel: "AI Search Visibility Verdict",
    verdictDesc: {
      "AI-READY": "Strong technical crawlability, entity trust graph, and citable structure across key commercial pages.",
      PARTIAL: "Indexable in part, but missing high-leverage entity signals (sameAs trust graph, JSON-LD, FAQ citability, or /llms.txt).",
      INVISIBLE: "Critical AI-search crawlability or bot blockers detected. Generative engines struggle to cite this website."
    },
    scoreLabel: "GEO Score",
    kpiPages: "Pages Audited",
    kpiEntity: "Entity sameAs Links",
    kpiSchemas: "JSON-LD Blocks",
    kpiIssues: "Prioritized Gaps",
    botsTitle: "1. AI Crawler Policy Matrix (Live AI Search vs. Model Training)",
    botsNote: "Important distinction: blocking training crawlers (GPTBot) is a governance choice, whereas blocking live search bots (OAI-SearchBot, PerplexityBot, Claude-SearchBot) directly removes your brand from real-time AI answers.",
    entityTitle: "2. Site-Wide Entity Authority, Trust Graph & Standards",
    pagesTitle: "3. Multi-Page Crawl & Citability Matrix",
    pageCols: { path: "Page Path", status: "HTTP", words: "SSR Words", h1: "Primary H1", schemas: "JSON-LD Types Found", signals: "Citability Signals" },
    benchTitle: "4. Live 4-Engine Buyer Prompt Citation Benchmark",
    benchSampleNote: "Tested live buyer-intent queries across ChatGPT Search, Perplexity, Claude, and Google AI Overviews to measure real brand citation share vs. direct competitors.",
    benchNotRun: "NOT RUN IN AUTOMATED-ONLY PASS — To avoid fabricated claims, this section is populated only after executing live manual buyer-intent prompts across ChatGPT Search, Perplexity AI, Claude, and Google AI Overviews (included in Standard & Premium packages).",
    benchCols: { prompt: "Buyer-Intent Query", chatgpt: "ChatGPT", perplexity: "Perplexity", claude: "Claude", googleAi: "Google AI", competitors: "Cited Instead / Root Cause" },
    benchStatus: { CITED: "CITED", MENTIONED: "MENTIONED", NOT_CITED: "NOT CITED" },
    roadmapTitle: "5. Prioritized 30-Day Remediation Roadmap & Copy-Paste Fixes",
    noFindings: "No blocking technical GEO gaps detected across the audited pages.",
    colSeverity: "Priority & Phase",
    colFinding: "Finding & Verified Evidence",
    colImpact: "AI Citation Impact",
    colAction: "Owner, Effort & Copy-Paste Fix",
    appendixTitle: "6. Ready-to-Deploy Starter Artifacts (Developer Handoff)",
    llmsStarterTitle: "Starter /llms.txt (Place at Domain Root — Recommended Emerging Standard)",
    jsonLdStarterTitle: "Complete JSON-LD @graph (Organization + sameAs + Service + FAQPage — Place in <head>)",
    honestyTitle: "Methodology, Honest Limitations & Out of Scope",
    honestyBullets: [
      "Strictly Read-Only: DevelopOss did not alter production code, CMS templates, DNS, or WAF settings.",
      "Honest /llms.txt Positioning: /llms.txt is a low-cost emerging standard that improves agent parsing, but is NOT a standalone ranking guarantee. Real AI citations require SSR crawlability + open live search bots + third-party entity authority (sameAs: LinkedIn, G2, Google Business, Crunchbase) + factual Q&A content.",
      "Out of Scope: Off-site PR/link building, paid search ads, and direct CMS/code deployment (your developer pastes the provided artifacts and validates via Schema.org Validator)."
    ],
    footer: "Prepared by DevelopOss — Solutions Architecture & AI Search Readiness · developoss.com",
    allowed: "ALLOWED",
    blocked: "BLOCKED",
    present: "PASS",
    missing: "MISSING",
    cardKicker: "FREE 1-PAGE AI SEARCH DIAGNOSTIC SNAPSHOT",
    cardCta: "Want the full 4-page multi-page PDF + complete /llms.txt & JSON-LD + 4-engine citation benchmark in 48h? Reply or visit developoss.com/en/agents-os"
  },
  es: {
    subtitle: "Auditoría de Visibilidad en Buscadores de IA y GEO (ChatGPT Search, Perplexity, Claude y Google IA)",
    badge: "AUDITORÍA MULTI-PÁGINA DE SOLO LECTURA POR URL PÚBLICA — Cero cambios en tu web",
    preparedFor: "Preparado para",
    website: "Sitio Web",
    date: "Fecha",
    verdictLabel: "Dictamen de Visibilidad en Buscadores de IA",
    verdictDesc: {
      "AI-READY": "Base técnica sólida de rastreabilidad, grafo de entidad y contenido citable en las páginas comerciales clave.",
      PARTIAL: "Visible parcialmente, pero faltan señales clave de autoridad de entidad (sameAs, JSON-LD, FAQ citable o /llms.txt).",
      INVISIBLE: "Se detectaron bloqueos críticos de rastreo o bots de IA. Los motores generativos no pueden citar este sitio de forma confiable."
    },
    scoreLabel: "Puntaje GEO",
    kpiPages: "Páginas Auditadas",
    kpiEntity: "Enlaces sameAs",
    kpiSchemas: "Bloques JSON-LD",
    kpiIssues: "Brechas Priorizadas",
    botsTitle: "1. Matriz de Acceso para Bots de IA (Búsqueda en Vivo vs. Entrenamiento)",
    botsNote: "Distinción clave: bloquear crawlers de entrenamiento (GPTBot) es una decisión de gobernanza, pero bloquear bots de búsqueda en vivo (OAI-SearchBot, PerplexityBot, Claude-SearchBot) elimina a tu marca de las respuestas actuales de IA.",
    entityTitle: "2. Autoridad de Entidad, Grafo de Confianza y Estándares del Sitio",
    pagesTitle: "3. Auditoría Multi-Página y Señales de Citabilidad",
    pageCols: { path: "Ruta Auditada", status: "HTTP", words: "Palabras SSR", h1: "H1 Principal", schemas: "Esquemas JSON-LD", signals: "Señales Citables" },
    benchTitle: "4. Benchmark Real de Citación en 4 Motores de IA",
    benchSampleNote: "Consultas reales de intención de compra probadas en ChatGPT Search, Perplexity, Claude y Google AI Overviews para medir tu presencia frente a competidores directos.",
    benchNotRun: "NO EJECUTADO EN ESCANEO AUTOMÁTICO — Para no inventar datos, esta tabla solo se completa tras ejecutar consultas manuales reales en ChatGPT Search, Perplexity AI, Claude y Google AI Overviews (incluido en los paquetes Standard y Premium).",
    benchCols: { prompt: "Consulta de Compra del Cliente", chatgpt: "ChatGPT", perplexity: "Perplexity", claude: "Claude", googleAi: "Google IA", competitors: "Citados en tu Lugar / Causa Raíz" },
    benchStatus: { CITED: "CITADO", MENTIONED: "MENCIONADO", NOT_CITED: "NO CITADO" },
    roadmapTitle: "5. Hoja de Ruta Priorizada a 30 Días y Correcciones Listas para Copiar",
    noFindings: "No se detectaron brechas técnicas bloqueantes en las páginas auditadas.",
    colSeverity: "Prioridad y Fase",
    colFinding: "Hallazgo y Evidencia Verificada",
    colImpact: "Impacto en Citas IA",
    colAction: "Responsable, Esfuerzo y Fix",
    appendixTitle: "6. Entregables Listos para Subir (Handoff a Desarrollo)",
    llmsStarterTitle: "Archivo /llms.txt Inicial (Subir en la raíz del dominio — Estándar Emergente Recomendado)",
    jsonLdStarterTitle: "JSON-LD @graph Completo (Organization + sameAs + Service + FAQPage — Pegar en <head>)",
    honestyTitle: "Metodología, Límites Honestos y Fuera de Alcance",
    honestyBullets: [
      "Estrictamente Solo Lectura: DevelopOss no modificó código productivo, plantillas CMS, DNS ni reglas de WAF.",
      "Postura honesta sobre /llms.txt: es un estándar emergente de 15 minutos que ordena el contexto para agentes IA, pero NO garantiza posicionamiento por sí solo. Las citas reales exigen HTML SSR + bots de búsqueda abiertos + autoridad externa (sameAs: LinkedIn, Google Business, G2, directorios) + respuestas factuales claras.",
      "Fuera de alcance: campañas de PR/backlinks externos, pauta paga e implementación directa en código/CMS (tu equipo copia los entregables y valida en Schema.org Validator)."
    ],
    footer: "Elaborado por DevelopOss — Arquitectura de Soluciones y Preparación para Buscadores de IA · developoss.com",
    allowed: "PERMITIDO",
    blocked: "BLOQUEADO",
    present: "OK",
    missing: "FALTA",
    cardKicker: "DIAGNÓSTICO GRATUITO DE VISIBILIDAD EN IA (1 PÁGINA)",
    cardCta: "¿Querés el reporte completo multi-página + /llms.txt y JSON-LD + benchmark en 4 motores de IA en 48 h? Respondé o visitá developoss.com/agents-os"
  }
};

const ES_FINDING_MAP = {
  WAF_BOT_CHALLENGE: {
    title: "La home devolvió desafío de WAF / protección antibots ante consulta HTTP",
    impact: "Reglas de WAF estrictas pueden bloquear accidentalmente a bots legítimos de búsqueda IA (OAI-SearchBot, PerplexityBot, Claude-SearchBot).",
    action: "Verificar en Cloudflare/WAF que los bots verificados de buscadores de IA estén permitidos."
  },
  SITE_UNREACHABLE: {
    title: "La página principal devolvió error HTTP o superó el tiempo de espera",
    impact: "Los crawlers de buscadores de IA no pueden leer ni indexar el sitio.",
    action: "Verificar DNS, certificado TLS, reglas de WAF y disponibilidad del servidor."
  },
  ROBOTS_MISSING: {
    title: "Archivo /robots.txt ausente o inválido",
    impact: "Los bots de IA no encuentran una política clara de acceso ni la ruta al sitemap.",
    action: "Publicar un /robots.txt limpio permitiendo OAI-SearchBot, PerplexityBot y Claude-SearchBot con la directiva Sitemap."
  },
  SITEMAP_MISSING: {
    title: "Falta /sitemap.xml válido",
    impact: "Los motores de IA no descubren páginas internas de precios, servicios ni preguntas frecuentes.",
    action: "Publicar un /sitemap.xml válido con todas las URLs canónicas y referenciarlo en /robots.txt."
  },
  LLMS_TXT_MISSING: {
    title: "No existe índice Markdown /llms.txt en la raíz del dominio",
    impact: "Aunque no garantiza citas por sí solo, /llms.txt entrega a los agentes IA un mapa limpio y sin ruido de tus páginas comerciales.",
    action: "Subir el archivo /llms.txt incluido en el Apéndice a la raíz del dominio (mejora rápida de 15 min)."
  },
  LLMS_TXT_INCOMPLETE: {
    title: "/llms.txt existe pero no cumple la estructura Markdown recomendada",
    impact: "Sin encabezado H1 y enlaces Markdown estructurados, los parsers de IA extraen contexto con menor precisión.",
    action: "Estructurar /llms.txt con # Nombre de Marca, resumen con > y lista de enlaces [Título](URL)."
  },
  SPA_EMPTY_HTML: {
    title: "Páginas comerciales entregan un contenedor SPA vacío (< 45 palabras en HTML inicial)",
    impact: "Varios crawlers de IA (como PerplexityBot y ClaudeBot) no ejecutan JS pesado: tu sitio se ve prácticamente en blanco.",
    action: "Habilitar Server-Side Rendering (SSR) o pre-renderizado estático (SSG) en todas las páginas públicas."
  },
  JSONLD_SYNTAX_ERROR: {
    title: "Error de sintaxis JSON dentro de <script type=\"application/ld+json\">",
    impact: "Los buscadores y extractores de IA descartan en silencio los bloques JSON-LD malformados.",
    action: "Validar y reparar la sintaxis JSON-LD con Schema.org Validator."
  },
  JSONLD_MISSING: {
    title: "Sin datos estructurados JSON-LD en ninguna de las páginas comerciales auditadas",
    impact: "Los modelos de IA deben adivinar identidad, servicios, precios y FAQs desde HTML crudo en lugar de leer hechos verificados.",
    action: "Insertar en <head> el JSON-LD @graph completo del Apéndice (Organization + sameAs + Service + FAQPage)."
  },
  JSONLD_NO_ORG: {
    title: "Falta esquema JSON-LD Organization / LocalBusiness en todo el sitio",
    impact: "Debilita la desambiguación de tu marca en ChatGPT Search, Perplexity y Google Knowledge Graph.",
    action: "Agregar esquema Organization/LocalBusiness con URL canónica, logo, contactPoint y sameAs."
  },
  ENTITY_SAMEAS_MISSING: {
    title: "Faltan enlaces externos de autoridad (sameAs) en el esquema Organization",
    impact: "Los motores generativos validan tu credibilidad cruzando perfiles externos (LinkedIn, Google Business, G2, Crunchbase, GitHub). Sin sameAs el grafo de entidad queda roto.",
    action: "Agregar URLs verificadas en el array \"sameAs\" dentro del JSON-LD de Organization/LocalBusiness."
  },
  JSONLD_NO_OFFER: {
    title: "Falta esquema Product / Service / SoftwareApplication en las páginas auditadas",
    impact: "Reduce la elegibilidad de citación cuando compradores preguntan a la IA por proveedores, alcance o precios en tu categoría.",
    action: "Agregar JSON-LD de Service / Product / SoftwareApplication en la home y páginas de servicios/precios."
  },
  JSONLD_NO_FAQ: {
    title: "Falta esquema FAQPage en las páginas auditadas",
    impact: "Los LLMs priorizan bloques Q&A concisos de 40–60 palabras respaldados por FAQPage al redactar respuestas directas.",
    action: "Sumar una sección de 5–8 preguntas frecuentes comerciales (precios, plazos, diferenciación) respaldada con JSON-LD FAQPage."
  },
  LOW_CITABILITY_SIGNALS: {
    title: "Baja densidad factual citable (sin referencias de precio ni encabezados Q&A detectados)",
    impact: "Cuando una web usa eslóganes genéricos en vez de hechos concretos, precios y respuestas directas, la IA cita a competidores más claros.",
    action: "Agregar tablas comparativas de alcance, rangos transparentes de precio y respuestas directas de 40 palabras."
  },
  META_INCOMPLETE: {
    title: "Falta etiqueta <title> o <meta name=\"description\"> en la home",
    impact: "Las citas y tarjetas de vista previa en buscadores de IA pierden claridad de posicionamiento.",
    action: "Definir <title> específico (50–60 caracteres) y meta description factual (140–160 caracteres)."
  },
  CANONICAL_MISSING: {
    title: "Falta etiqueta rel=\"canonical\" en la home",
    impact: "Las variantes de URL (www, parámetros UTM) diluyen la autoridad de entidad ante los crawlers.",
    action: "Agregar <link rel=\"canonical\" href=\"...\" /> dentro de <head>."
  },
  H1_MISSING: {
    title: "No se detectó encabezado <h1> en el HTML inicial de la home",
    impact: "La jerarquía temática principal queda ambigua para crawlers sin JS.",
    action: "Asegurar un único <h1> renderizado en servidor declarando claramente qué hace la empresa."
  }
};

const PHASE_ES = { "Week 1 (P0)": "Semana 1 (P0)", "Week 1-2 (P1)": "Semana 1–2 (P1)", "Week 2-4 (P2)": "Semana 2–4 (P2)" };
const OWNER_ES = { "Developer": "Programador", "DevOps / Dev": "DevOps / Dev", "Marketing + Dev": "Marketing + Dev", "Marketing / Dev": "Marketing / Dev", "Marketing / Founder": "Marketing / Founder" };

function localizeFinding(f, lang) {
  if (lang !== "es") return f;
  const phase = PHASE_ES[f.phase] || f.phase;
  const owner = OWNER_ES[f.owner] || f.owner;
  if (f.id.startsWith("BOT_BLOCKED_")) {
    const bot = f.title.split(" ")[0];
    if (f.id === "BOT_BLOCKED_GPTBOT") {
      return {
        ...f, phase, owner,
        title: "GPTBot (OpenAI — entrenamiento) está bloqueado en robots.txt",
        impact: "Restringe rastreo de entrenamiento; confirmar si es intencional manteniendo OAI-SearchBot abierto para búsqueda en vivo.",
        action: "Confirmar si bloquear GPTBot es intencional y asegurar Allow: / explícito para OAI-SearchBot y PerplexityBot."
      };
    }
    return {
      ...f, phase, owner,
      title: `${bot} está bloqueado en robots.txt`,
      impact: `Este motor de IA no puede rastrear ni citar tu sitio en respuestas de búsqueda en vivo.`,
      action: `Agregar una regla explícita Allow: / para ${bot} en /robots.txt.`
    };
  }
  const m = ES_FINDING_MAP[f.id];
  return m ? { ...f, phase, owner, title: m.title, impact: m.impact, action: m.action } : { ...f, phase, owner };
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
  return `<svg width="94" height="94" viewBox="0 0 96 96" aria-label="Score ${score}">
    <circle cx="48" cy="48" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="9"/>
    <circle cx="48" cy="48" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}" transform="rotate(-90 48 48)"/>
    <text x="48" y="53" text-anchor="middle" font-size="22" font-weight="800" fill="#0f172a">${score}</text>
    <text x="48" y="67" text-anchor="middle" font-size="9" font-weight="600" fill="#64748b">/ 100</text>
  </svg>`;
}

function renderBenchPill(val, t) {
  const key = String(val || "NOT_CITED").toUpperCase();
  const cls = key === "CITED" ? "bp-ok" : key === "MENTIONED" ? "bp-warn" : "bp-bad";
  const label = t.benchStatus[key] || key;
  return `<span class="bp ${cls}">${esc(label)}</span>`;
}

export function renderGeoHtml(report, opts = {}) {
  const lang = opts.lang === "es" ? "es" : "en";
  const t = I18N[lang];
  const client = opts.client || report.target.host;
  const dateStr = opts.date || report.scannedAt.slice(0, 10);
  const logoUri = loadLogoDataUri(opts.logo);
  const pal = verdictPalette(report.verdict);
  const ent = report.checks.siteWideEntity || {
    pagesAudited: (report.auditedPages || []).length || 1,
    jsonLdCount: report.checks.homepage.jsonLdCount || 0,
    hasOrgSchema: report.checks.homepage.hasOrgSchema,
    hasOfferSchema: report.checks.homepage.hasOfferSchema,
    hasFaqSchema: report.checks.homepage.hasFaqSchema,
    sameAsCount: 0,
    sameAs: []
  };

  const botCards = report.checks.aiBots.map((b) => `
    <div class="bot-card ${b.allowed ? "ok" : "bad"}">
      <div class="bot-top"><span class="bot-name">${esc(b.name)}</span><span class="pill ${b.allowed ? "pill-ok" : "pill-bad"}">${b.allowed ? t.allowed : t.blocked}</span></div>
      <div class="bot-eng">${esc(b.engine)} · ${esc(b.role || "")}</div>
    </div>`).join("");

  const stdChips = [
    ["/robots.txt", report.checks.robotsTxt.present],
    ["/llms.txt", report.checks.llmsTxt.present],
    [`/sitemap.xml (${report.checks.sitemap.urlCount})`, report.checks.sitemap.valid],
    [`JSON-LD (${ent.jsonLdCount})`, ent.jsonLdCount > 0],
    ["Organization / LocalBusiness", ent.hasOrgSchema],
    [`sameAs Trust Graph (${ent.sameAsCount})`, ent.sameAsCount > 0],
    ["Service / Product Schema", ent.hasOfferSchema],
    ["FAQPage Schema", ent.hasFaqSchema],
    [`SSR Text (${report.checks.homepage.wordCount}w)`, !report.checks.homepage.isEmptySpaShell],
    ["Canonical Tag", Boolean(report.checks.homepage.canonical)]
  ].map(([label, ok]) => `<span class="chip ${ok ? "chip-ok" : "chip-miss"}">${ok ? t.present : t.missing} · ${esc(label)}</span>`).join("");

  const pagesRows = (report.auditedPages || []).map((p) => {
    const sigs = [];
    if (p.hasCanonical) sigs.push("Canonical");
    if (p.hasExplicitPricingSignal) sigs.push(lang === "es" ? "Precios" : "Pricing");
    if (p.questionHeadingCount > 0) sigs.push(`Q&A(${p.questionHeadingCount})`);
    const wordsBadge = p.isEmptySpaShell
      ? `<span class="bp bp-bad">${p.wordCount}w (SPA)</span>`
      : `<strong>${p.wordCount}w</strong>`;
    return `<tr>
      <td><code>${esc(p.path)}</code></td>
      <td><span class="bp ${p.httpStatus === 200 ? "bp-ok" : "bp-bad"}">${esc(p.httpStatus)}</span></td>
      <td>${wordsBadge}</td>
      <td>${esc((p.h1 || (lang === "es" ? "(Sin H1)" : "(No H1)")).slice(0, 56))}</td>
      <td><code>${esc((p.jsonLdTypes || []).slice(0, 4).join(", ") || "—")}</code></td>
      <td>${esc(sigs.join(" · ") || "—")}</td>
    </tr>`;
  }).join("");

  const benchData = Array.isArray(report.citationBenchmark) && report.citationBenchmark.length > 0
    ? report.citationBenchmark
    : null;

  const benchHtml = benchData
    ? `<p class="sub-note">${esc(t.benchSampleNote)}</p>
       <table>
         <thead>
           <tr>
             <th style="width:31%;">${esc(t.benchCols.prompt)}</th>
             <th style="width:10%;">${esc(t.benchCols.chatgpt)}</th>
             <th style="width:11%;">${esc(t.benchCols.perplexity)}</th>
             <th style="width:10%;">${esc(t.benchCols.claude)}</th>
             <th style="width:11%;">${esc(t.benchCols.googleAi)}</th>
             <th style="width:27%;">${esc(t.benchCols.competitors)}</th>
           </tr>
         </thead>
         <tbody>
           ${benchData.map((row) => `<tr>
             <td><strong>"${esc(lang === "es" && row.promptEs ? row.promptEs : row.prompt)}"</strong></td>
             <td>${renderBenchPill(row.chatgpt, t)}</td>
             <td>${renderBenchPill(row.perplexity, t)}</td>
             <td>${renderBenchPill(row.claude, t)}</td>
             <td>${renderBenchPill(row.googleAi, t)}</td>
             <td>${esc(lang === "es" && row.notesEs ? row.notesEs : row.notes)}</td>
           </tr>`).join("")}
         </tbody>
       </table>`
    : `<div class="not-run">${esc(t.benchNotRun)}</div>`;

  const rows = report.findings.length
    ? report.findings.map((raw) => {
        const f = localizeFinding(raw, lang);
        const sevClass = f.severity === "CRITICAL" ? "sev-crit" : f.severity === "HIGH" ? "sev-high" : "sev-med";
        return `<tr>
          <td>
            <span class="sev ${sevClass}">${esc(f.severity)}</span>
            <div class="phase-lbl">${esc(f.phase || "")}</div>
          </td>
          <td>
            <div class="f-title">${esc(f.title)}</div>
            <div class="f-ev"><code>${esc(f.evidence)}</code></div>
          </td>
          <td>${esc(f.impact)}</td>
          <td>
            <div class="owner-row"><strong>${esc(f.owner || "Dev")}</strong> · ${esc(f.effort || "30m")}</div>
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
<title>DevelopOss GEO Audit v2.0 — ${esc(client)}</title>
<style>
  @page { size: A4; margin: 13mm 11mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #fff; line-height: 1.44; font-size: 12.2px; }
  .wrap { max-width: 920px; margin: 0 auto; }
  .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 12px; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 11px; }
  .brand img { width: 40px; height: 40px; object-fit: contain; }
  .brand-name { font-size: 19px; font-weight: 800; letter-spacing: -0.02em; }
  .brand-sub { font-size: 11px; color: #475569; margin-top: 2px; }
  .meta { text-align: right; font-size: 11px; color: #334155; }
  .meta strong { color: #0f172a; }
  .badge { display: inline-block; background: #e0f2fe; color: #0369a1; border: 1px solid #bae6fd; font-size: 10px; font-weight: 700; padding: 3px 10px; border-radius: 999px; margin-bottom: 12px; letter-spacing: 0.03em; }
  .verdict { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 14px 18px; border-radius: 12px; background: ${pal.bg}; border: 1.5px solid ${pal.border}; margin-bottom: 12px; break-inside: avoid; }
  .v-left { flex: 1; }
  .v-kicker { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: ${pal.color}; }
  .v-tag { font-size: 24px; font-weight: 900; color: ${pal.color}; letter-spacing: -0.02em; margin: 2px 0 4px; white-space: nowrap; }
  .v-desc { font-size: 12px; color: #334155; }
  .v-right { text-align: center; flex-shrink: 0; }
  .v-score-lbl { font-size: 9.5px; font-weight: 700; color: #475569; text-transform: uppercase; margin-top: 1px; }
  .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; break-inside: avoid; }
  .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 9px; padding: 9px 12px; }
  .kpi-num { font-size: 20px; font-weight: 800; color: #0f172a; line-height: 1.1; }
  .kpi-lbl { font-size: 10.5px; color: #64748b; margin-top: 2px; font-weight: 600; }
  h2 { font-size: 13.5px; font-weight: 800; color: #0f172a; margin: 16px 0 8px; padding-bottom: 4px; border-bottom: 1px solid #cbd5e1; break-after: avoid; page-break-after: avoid; }
  .sub-note { font-size: 11px; color: #475569; margin: 0 0 8px; break-after: avoid; }
  .bot-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 10px; break-inside: avoid; }
  .bot-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .bot-card.bad { background: #fef2f2; border-color: #fecaca; }
  .bot-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 3px; }
  .bot-name { font-weight: 700; font-size: 11.5px; color: #0f172a; }
  .bot-eng { font-size: 10px; color: #64748b; }
  .pill { display: inline-block; font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 999px; white-space: nowrap; }
  .pill-ok { background: #dcfce7; color: #166534; }
  .pill-bad { background: #fee2e2; color: #991b1b; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 10px; break-inside: avoid; }
  .chip { font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 6px; border: 1px solid; }
  .chip-ok { background: #ecfdf5; color: #065f46; border-color: #a7f3d0; }
  .chip-miss { background: #fff1f2; color: #9f1239; border-color: #fecdd3; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11.2px; }
  th { text-align: left; background: #f1f5f9; color: #334155; font-weight: 700; padding: 7px 8px; border-bottom: 2px solid #cbd5e1; font-size: 10px; text-transform: uppercase; letter-spacing: 0.03em; }
  td { padding: 7.5px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  .bp { display: inline-block; font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 4px; white-space: nowrap; }
  .bp-ok { background: #dcfce7; color: #166534; }
  .bp-warn { background: #fef3c7; color: #92400e; }
  .bp-bad { background: #fee2e2; color: #991b1b; }
  .not-run { background: #f8fafc; border: 1px dashed #94a3b8; border-radius: 8px; padding: 11px 14px; font-size: 11px; color: #475569; margin-bottom: 12px; break-inside: avoid; }
  .sev { display: inline-block; font-size: 9.5px; font-weight: 800; padding: 2.5px 6px; border-radius: 5px; white-space: nowrap; }
  .sev-crit { background: #fee2e2; color: #991b1b; }
  .sev-high { background: #ffedd5; color: #9a3412; }
  .sev-med { background: #fef9c3; color: #854d0e; }
  .phase-lbl { font-size: 9.5px; font-weight: 700; color: #475569; margin-top: 4px; }
  .owner-row { font-size: 10px; color: #0369a1; margin-bottom: 3px; }
  .f-title { font-weight: 700; color: #0f172a; margin-bottom: 3px; }
  .f-ev code, td code { font-size: 9.8px; background: #f1f5f9; padding: 1.5px 4px; border-radius: 4px; color: #334155; word-break: break-word; display: inline-block; }
  .fix-code { margin: 5px 0 0; background: #ecfdf5; border: 1px solid #a7f3d0; color: #064e3b; padding: 6px 8px; border-radius: 5px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 9.5px; white-space: pre-wrap; word-break: break-word; }
  .appendix-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; break-inside: avoid; }
  .appendix-box h3 { margin: 0 0 6px; font-size: 11.5px; color: #0f172a; }
  .appendix-box pre { margin: 0; background: #0f172a; color: #e2e8f0; padding: 9px 11px; border-radius: 6px; font-size: 9.2px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, Consolas, monospace; line-height: 1.4; }
  .scope { background: #f8fafc; border-left: 4px solid #0284c7; padding: 10px 14px; border-radius: 0 8px 8px 0; font-size: 11px; color: #334155; break-inside: avoid; margin-top: 12px; }
  .scope strong { color: #0f172a; display: block; margin-bottom: 4px; }
  .scope ul { margin: 0; padding-left: 16px; }
  .scope li { margin-bottom: 3px; }
  .ftr { margin-top: 14px; padding-top: 9px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #64748b; text-align: center; }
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

  <div class="kpi-row">
    <div class="kpi"><div class="kpi-num">${ent.pagesAudited}</div><div class="kpi-lbl">${esc(t.kpiPages)}</div></div>
    <div class="kpi"><div class="kpi-num">${ent.sameAsCount}</div><div class="kpi-lbl">${esc(t.kpiEntity)}</div></div>
    <div class="kpi"><div class="kpi-num">${ent.jsonLdCount}</div><div class="kpi-lbl">${esc(t.kpiSchemas)}</div></div>
    <div class="kpi"><div class="kpi-num">${report.counts.TOTAL}</div><div class="kpi-lbl">${esc(t.kpiIssues)}</div></div>
  </div>

  <h2>${esc(t.botsTitle)}</h2>
  <p class="sub-note">${esc(t.botsNote)}</p>
  <div class="bot-grid">${botCards}</div>

  <h2>${esc(t.entityTitle)}</h2>
  <div class="chips">${stdChips}</div>

  ${pagesRows ? `<h2>${esc(t.pagesTitle)}</h2>
  <table>
    <thead>
      <tr>
        <th style="width:16%;">${esc(t.pageCols.path)}</th>
        <th style="width:7%;">${esc(t.pageCols.status)}</th>
        <th style="width:11%;">${esc(t.pageCols.words)}</th>
        <th style="width:27%;">${esc(t.pageCols.h1)}</th>
        <th style="width:23%;">${esc(t.pageCols.schemas)}</th>
        <th style="width:16%;">${esc(t.pageCols.signals)}</th>
      </tr>
    </thead>
    <tbody>${pagesRows}</tbody>
  </table>` : ""}

  <h2>${esc(t.benchTitle)}</h2>
  ${benchHtml}

  <h2>${esc(t.roadmapTitle)}</h2>
  <table>
    <thead>
      <tr>
        <th style="width:12%;">${esc(t.colSeverity)}</th>
        <th style="width:29%;">${esc(t.colFinding)}</th>
        <th style="width:25%;">${esc(t.colImpact)}</th>
        <th style="width:34%;">${esc(t.colAction)}</th>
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
    <strong>${esc(t.honestyTitle)}</strong>
    <ul>${t.honestyBullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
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
    ["JSON-LD", (report.checks.siteWideEntity?.jsonLdCount ?? report.checks.homepage.jsonLdCount) > 0],
    ["sameAs", (report.checks.siteWideEntity?.sameAsCount ?? 0) > 0],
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
  <div class="cta"><span>${esc(t.cardCta)}</span></div>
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
