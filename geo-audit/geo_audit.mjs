#!/usr/bin/env node
/**
 * DevelopOss AI Search & GEO Readiness Scanner (v2.0.0)
 * Strictly READ-ONLY public-URL multi-page diagnostic ($0 AI tokens).
 *
 * Audits Home + up to 5 key commercial pages (auto-discovered from sitemap.xml & navigation):
 *  - robots.txt policy split: AI Search Bots (OAI-SearchBot, PerplexityBot, Claude-SearchBot)
 *    vs AI Training Bots (GPTBot, ClaudeBot, Google-Extended)
 *  - /llms.txt & /llms-full.txt (honestly scoped as recommended emerging standard, detects soft-404/empty stubs)
 *  - /sitemap.xml reachability & URL count
 *  - Multi-page SSR vs Empty SPA detection, H1, canonical, meta description & citability signals
 *  - Site-wide JSON-LD Schema aggregation + Entity Authority (sameAs trust graph, contactPoint, FAQPage, Service/Product)
 *  - Prioritized 30-day roadmap with Effort, Owner (Dev vs Marketing) & Copy-Paste Artifacts
 *
 * Usage:
 *   node geo_audit.mjs --url="https://example.com" [--out="./geo-report.json"] [--max-pages=5] [--benchmark="./bench.json"] [--json]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const AI_BOTS = [
  { name: "OAI-SearchBot", engine: "ChatGPT Search", role: "Live AI Search", criticalIfBlocked: true },
  { name: "PerplexityBot", engine: "Perplexity AI", role: "Live AI Search", criticalIfBlocked: true },
  { name: "Claude-SearchBot", engine: "Claude Search", role: "Live AI Search", criticalIfBlocked: false },
  { name: "ClaudeBot", engine: "Anthropic Crawler", role: "Indexing / Training", criticalIfBlocked: false },
  { name: "GPTBot", engine: "OpenAI Crawler", role: "Model Training", criticalIfBlocked: false },
  { name: "Google-Extended", engine: "Google Gemini / AI", role: "AI Grounding / Training", criticalIfBlocked: false }
];

const KEY_PAGE_PATTERNS = [
  { key: "pricing", re: /\/(pricing|precios|plans|planes|tarifas)(\/|$)/i },
  { key: "services", re: /\/(services|servicios|features|funcionalidades|product|producto|solutions|soluciones|treatments|tratamientos)(\/|$)/i },
  { key: "faq", re: /\/(faq|faqs|preguntas-frecuentes|help|ayuda)(\/|$)/i },
  { key: "about", re: /\/(about|nosotros|quienes-somos|company|empresa|equipo)(\/|$)/i },
  { key: "contact", re: /\/(contact|contacto|book|demo|agendar)(\/|$)/i }
];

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

function normalizeBaseUrl(raw) {
  let s = String(raw || "").trim();
  if (!s) throw new Error("Missing --url parameter");
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const u = new URL(s);
  return {
    inputUrl: u.toString(),
    origin: u.origin,
    host: u.hostname.replace(/^www\./i, "")
  };
}

async function fetchSafe(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9,es;q=0.8"
      }
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url,
      contentType: (res.headers.get("content-type") || "").toLowerCase(),
      ms: Date.now() - started,
      text: text.slice(0, 600000),
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      finalUrl: url,
      contentType: "",
      ms: Date.now() - started,
      text: "",
      error: err?.name === "AbortError" ? `Timeout after ${timeoutMs}ms` : String(err?.message || err)
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseRobotsTxt(raw) {
  const lines = String(raw || "").split(/\r?\n/);
  const groups = [];
  let currentAgents = [];
  let currentRules = [];
  const sitemaps = [];

  const flush = () => {
    if (currentAgents.length > 0) {
      groups.push({ agents: currentAgents, rules: currentRules });
      currentAgents = [];
      currentRules = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    if (key === "sitemap" && val) sitemaps.push(val);
    else if (key === "user-agent") {
      if (currentRules.length > 0) flush();
      currentAgents.push(val.toLowerCase());
    } else if (key === "disallow" || key === "allow") {
      currentRules.push({ type: key, path: val });
    }
  }
  flush();

  const evaluateBot = (botName) => {
    const lower = botName.toLowerCase();
    let matched = groups.filter((g) => g.agents.includes(lower));
    let source = "explicit";
    if (matched.length === 0) {
      matched = groups.filter((g) => g.agents.includes("*"));
      source = matched.length ? "wildcard" : "default_open";
    }
    if (matched.length === 0) return { allowed: true, source: "default_open", rule: "(no rule — allowed)" };

    const rules = matched.flatMap((g) => g.rules);
    let best = null;
    for (const r of rules) {
      if (r.path === "") continue;
      if (r.path === "/" || r.path === "/*") {
        if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.type === "allow")) {
          best = r;
        }
      }
    }
    if (best && best.type === "disallow") {
      return { allowed: false, source, rule: `Disallow: ${best.path}` };
    }
    return { allowed: true, source, rule: best ? `Allow: ${best.path}` : "Allowed" };
  };

  return { groupsCount: groups.length, sitemaps, evaluateBot };
}

function decodeEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]+>/g, " "));
}

function parseMetaTag(html, attrName, attrVal) {
  const re = new RegExp(`<meta\\b[^>]*${attrName}=["']${attrVal}["'][^>]*>`, "i");
  const m = html.match(re);
  if (!m) return "";
  const cm = m[0].match(/content=["']([^"']*)["']/i);
  return cm ? decodeEntities(cm[1]) : "";
}

function inspectJsonLdNodes(blocks) {
  const types = new Set();
  const sameAsUrls = new Set();
  let hasContactPoint = false;
  let hasAddressOrArea = false;
  let hasLogo = false;

  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (typeof node["@type"] === "string") types.add(node["@type"]);
    else if (Array.isArray(node["@type"])) node["@type"].forEach((t) => typeof t === "string" && types.add(t));

    if (typeof node.sameAs === "string" && node.sameAs.startsWith("http")) sameAsUrls.add(node.sameAs);
    else if (Array.isArray(node.sameAs)) {
      node.sameAs.forEach((u) => { if (typeof u === "string" && u.startsWith("http")) sameAsUrls.add(u); });
    }
    if (node.contactPoint || node.telephone || node.email) hasContactPoint = true;
    if (node.address || node.areaServed) hasAddressOrArea = true;
    if (node.logo) hasLogo = true;

    for (const val of Object.values(node)) {
      if (val && typeof val === "object") walk(val);
    }
  };
  blocks.forEach(walk);

  return {
    types: [...types],
    sameAs: [...sameAsUrls],
    hasContactPoint,
    hasAddressOrArea,
    hasLogo
  };
}

function parseHtmlPage(html, origin, pageUrl) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]) : "";
  const description = parseMetaTag(html, "name", "description");
  const ogTitle = parseMetaTag(html, "property", "og:title");
  const ogDesc = parseMetaTag(html, "property", "og:description");
  const ogImage = parseMetaTag(html, "property", "og:image");
  const canonicalTag = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i);
  const canonicalHref = canonicalTag ? canonicalTag[0].match(/href=["']([^"']+)["']/i) : null;
  const canonical = canonicalHref ? canonicalHref[1].trim() : "";
  const langMatch = html.match(/<html\b[^>]*lang=["']([^"']+)["']/i);
  const htmlLang = langMatch ? langMatch[1].trim() : "";

  const h1s = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
  const h2s = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
  const h3s = [...html.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
  const questionHeadings = [...h2s, ...h3s].filter((h) => /\?$/.test(h.trim()) || /^(what|how|why|who|when|can|do|does|qué|cómo|por qué|quién|cuándo|cuánto|puedo|hacen)/i.test(h.trim()));

  const jsonLdBlocks = [];
  let invalidJsonLdCount = 0;
  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const rawJson = m[1].trim();
    if (!rawJson) continue;
    try {
      jsonLdBlocks.push(JSON.parse(rawJson));
    } catch {
      invalidJsonLdCount++;
    }
  }
  const ldInfo = inspectJsonLdNodes(jsonLdBlocks);

  const NOISE_NAV_RE = /(login|log in|sign in|sign up|signup|register|privacy|terms|cookie|legal|cart|checkout|account|dashboard|forgot|reset|status|mailto:|tel:|javascript:|^en$|^es$|^fr$|^de$)/i;
  const PRIORITY_NAV_RE = /(pricing|precios|features|services|servicios|product|producto|solutions|soluciones|docs|documentation|about|nosotros|faq|cases|casos|contact|contacto|agents|platform|enterprise)/i;
  const navCandidates = [];
  const seenUrls = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].trim();
    const label = stripTags(m[2]).slice(0, 60);
    if (!label || label.length < 2 || NOISE_NAV_RE.test(label) || NOISE_NAV_RE.test(href)) continue;
    let abs = "";
    try {
      const u = new URL(href, origin);
      if (u.origin !== origin) continue;
      if (/\.(png|jpe?g|webp|svg|pdf|ico|css|js|mp4|xml|txt)$/i.test(u.pathname)) continue;
      abs = u.origin + (u.pathname === "/" ? "/" : u.pathname.replace(/\/+$/, ""));
    } catch { continue; }
    if (abs === origin + "/" || seenUrls.has(abs)) continue;
    seenUrls.add(abs);
    navCandidates.push({ label, url: abs, prio: PRIORITY_NAV_RE.test(abs + " " + label) ? 0 : 1 });
  }
  navCandidates.sort((a, b) => a.prio - b.prio);
  const navLinks = navCandidates.slice(0, 12).map(({ label, url }) => ({ label, url }));

  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyRaw = bodyMatch ? bodyMatch[1] : html;
  const visibleText = stripTags(
    bodyRaw
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
  );
  const words = visibleText.split(/\s+/).filter((w) => w.length > 1);
  const wordCount = words.length;
  const isEmptySpaShell = wordCount < 45 || (wordCount < 60 && /id=["'](root|app|__next)["']/i.test(html));
  const hasExplicitPricingSignal = /(\$|€|£|USD|EUR)\s?\d{2,}|\/mo\b|\/month\b|\/mes\b|desde\s+\$?\d/i.test(visibleText);
  const hasStructuredListsOrTables = /<(ul|ol|table)\b/i.test(bodyRaw);

  let pathName = "/";
  try { pathName = new URL(pageUrl).pathname || "/"; } catch {}

  return {
    url: pageUrl,
    path: pathName,
    title,
    description,
    ogTitle,
    ogDesc,
    ogImage,
    canonical,
    htmlLang,
    h1: h1s[0] || "",
    h1Count: h1s.length,
    h2s: h2s.slice(0, 10),
    h2Count: h2s.length,
    questionHeadingCount: questionHeadings.length,
    wordCount,
    isEmptySpaShell,
    hasExplicitPricingSignal,
    hasStructuredListsOrTables,
    jsonLdCount: jsonLdBlocks.length,
    invalidJsonLdCount,
    jsonLdTypes: ldInfo.types,
    sameAs: ldInfo.sameAs,
    hasContactPoint: ldInfo.hasContactPoint,
    hasAddressOrArea: ldInfo.hasAddressOrArea,
    hasLogo: ldInfo.hasLogo,
    navLinks
  };
}

function isLikelyHtmlSoft404(res, expectedPath = "") {
  if (!res.ok) return true;
  if (res.contentType.includes("text/html")) return true;
  if (expectedPath && res.finalUrl && !res.finalUrl.toLowerCase().includes(expectedPath.toLowerCase())) return true;
  const head = res.text.trim().slice(0, 400).toLowerCase();
  return head.startsWith("<!doctype html") || head.startsWith("<html") || head.includes("<body") || head.includes("<script");
}

function selectKeySubpages(origin, homeNavLinks, sitemapXmlText, maxExtraPages = 4) {
  const candidates = new Map();
  for (const l of homeNavLinks) candidates.set(l.url, l.label);

  if (sitemapXmlText) {
    for (const m of sitemapXmlText.matchAll(/<loc>\s*(https?:\/\/[^<\s]+)\s*<\/loc>/gi)) {
      try {
        const u = new URL(m[1].trim());
        if (u.origin !== origin) continue;
        const clean = u.origin + (u.pathname === "/" ? "/" : u.pathname.replace(/\/+$/, ""));
        if (clean !== origin + "/" && !candidates.has(clean)) {
          candidates.set(clean, u.pathname.replace(/^\//, ""));
        }
      } catch {}
    }
  }

  const picked = [];
  const pickedSet = new Set();
  // First pass: pick one best match per commercial category (pricing, services, faq, about, contact)
  for (const cat of KEY_PAGE_PATTERNS) {
    if (picked.length >= maxExtraPages) break;
    for (const [url] of candidates) {
      if (pickedSet.has(url)) continue;
      if (cat.re.test(url)) {
        picked.push(url);
        pickedSet.add(url);
        break;
      }
    }
  }
  // Second pass: fill up to maxExtraPages from top nav links
  for (const l of homeNavLinks) {
    if (picked.length >= maxExtraPages) break;
    if (!pickedSet.has(l.url)) {
      picked.push(l.url);
      pickedSet.add(l.url);
    }
  }
  return picked;
}

function buildStarterLlmsTxt(host, origin, home, auditedPages) {
  const brand = (home.title.split(/[|–—-]/)[0] || host).trim();
  const summary = home.description || home.ogDesc || `${brand} official website, services, and technical documentation.`;

  const pageLines = [];
  const seen = new Set();
  for (const p of auditedPages) {
    if (p.httpStatus !== 200 || seen.has(p.url)) continue;
    seen.add(p.url);
    const label = p.path === "/" ? "Home" : (p.h1 || p.title.split(/[|–—-]/)[0] || p.path).trim().slice(0, 65);
    const desc = p.description ? `: ${p.description.slice(0, 110)}` : "";
    pageLines.push(`- [${label}](${p.url})${desc}`);
  }
  for (const l of home.navLinks) {
    if (pageLines.length >= 8) break;
    if (seen.has(l.url)) continue;
    seen.add(l.url);
    pageLines.push(`- [${l.label}](${l.url})`);
  }

  return [
    `# ${brand}`,
    "",
    `> ${summary}`,
    "",
    "## Core Commercial Pages",
    ...(pageLines.length ? pageLines : [`- [Home](${origin}/)`]),
    "",
    "## Core Topics & Capabilities",
    ...(home.h2s.length
      ? home.h2s.slice(0, 6).map((h) => `- ${h}`)
      : ["- Core offerings, transparent pricing, and customer support"]),
    "",
    "## Canonical & Discovery",
    `- Official Website: ${origin}/`,
    `- XML Sitemap: ${origin}/sitemap.xml`,
    ""
  ].join("\n");
}

function buildStarterJsonLd(host, origin, home) {
  const brand = (home.title.split(/[|–—-]/)[0] || host).trim();
  const desc = home.description || home.ogDesc || `${brand} official platform and services.`;
  const obj = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        "name": brand,
        "url": `${origin}/`,
        ...(home.ogImage ? { "logo": home.ogImage } : {}),
        "description": desc,
        "sameAs": [
          "https://www.linkedin.com/company/YOUR-HANDLE",
          "https://github.com/YOUR-HANDLE"
        ],
        "contactPoint": {
          "@type": "ContactPoint",
          "contactType": "customer service",
          "availableLanguage": ["English", "Spanish"]
        }
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        "url": `${origin}/`,
        "name": brand,
        "publisher": { "@id": `${origin}/#organization` }
      },
      {
        "@type": "Service",
        "@id": `${origin}/#primary-service`,
        "name": `${brand} Core Service`,
        "provider": { "@id": `${origin}/#organization` },
        "description": desc,
        "areaServed": "Worldwide"
      },
      {
        "@type": "FAQPage",
        "@id": `${origin}/#faq`,
        "mainEntity": [
          {
            "@type": "Question",
            "name": `What does ${brand} do?`,
            "acceptedAnswer": {
              "@type": "Answer",
              "text": desc
            }
          },
          {
            "@type": "Question",
            "name": `How does pricing and onboarding work with ${brand}?`,
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Replace with a direct 40-word factual answer stating pricing tiers, turnaround time, and how to get started."
            }
          }
        ]
      }
    ]
  };
  return JSON.stringify(obj, null, 2);
}

export async function auditWebsiteGeo(targetUrl, options = {}) {
  const timeoutMs = Number(options.timeout || 12000);
  const maxExtraPages = Math.max(0, Math.min(8, Number(options.maxPages ?? 4)));
  const { inputUrl, origin, host } = normalizeBaseUrl(targetUrl);

  const [homeRes, robotsRes, llmsRes, llmsFullRes] = await Promise.all([
    fetchSafe(inputUrl, timeoutMs),
    fetchSafe(`${origin}/robots.txt`, timeoutMs),
    fetchSafe(`${origin}/llms.txt`, timeoutMs),
    fetchSafe(`${origin}/llms-full.txt`, timeoutMs)
  ]);

  const findings = [];
  const addFinding = (id, severity, category, title, impact, evidence, action, fixSnippet = "", meta = {}) => {
    findings.push({
      id,
      severity,
      category,
      title,
      impact,
      evidence,
      action,
      fixSnippet,
      effort: meta.effort || "30 min",
      owner: meta.owner || "Developer",
      phase: meta.phase || (severity === "CRITICAL" ? "Week 1 (P0)" : severity === "HIGH" ? "Week 1-2 (P1)" : "Week 2-4 (P2)")
    });
  };

  const wafBlocked = homeRes.status === 403 || homeRes.status === 429 || homeRes.status === 503
    || /cf-browser-verification|just a moment|attention required|perimeterx|datadome/i.test(homeRes.text.slice(0, 4000));

  if (!homeRes.ok) {
    addFinding(
      wafBlocked ? "WAF_BOT_CHALLENGE" : "SITE_UNREACHABLE",
      wafBlocked ? "HIGH" : "CRITICAL",
      "Availability & Crawlability",
      wafBlocked
        ? "Homepage returned WAF / bot-protection challenge to automated HTTP fetch"
        : "Target homepage returned HTTP error or timed out",
      wafBlocked
        ? "Strict WAF rules can accidentally block AI search crawlers (OAI-SearchBot, PerplexityBot, Claude-SearchBot) unless explicitly allowlisted."
        : "AI search crawlers cannot read or index the website at all.",
      homeRes.error || `HTTP ${homeRes.status} from ${homeRes.finalUrl}`,
      wafBlocked
        ? "Verify Cloudflare/WAF Bot Management rules explicitly allow verified AI search bots (OAI-SearchBot, PerplexityBot, Claude-SearchBot)."
        : "Verify DNS, TLS certificate, WAF bot rules, and server uptime before running GEO optimization.",
      "",
      { effort: "30 min", owner: "DevOps / Dev", phase: "Week 1 (P0)" }
    );
  }

  const home = parseHtmlPage(homeRes.text || "", origin, homeRes.finalUrl || inputUrl);

  // Robots.txt analysis
  const robotsPresent = robotsRes.ok && !isLikelyHtmlSoft404(robotsRes, "robots.txt");
  const robotsParsed = robotsPresent ? parseRobotsTxt(robotsRes.text) : parseRobotsTxt("");
  const botMatrix = AI_BOTS.map((b) => ({ ...b, ...robotsParsed.evaluateBot(b.name) }));

  // Sitemap analysis
  const sitemapUrl = robotsParsed.sitemaps[0] || `${origin}/sitemap.xml`;
  const sitemapRes = await fetchSafe(sitemapUrl, timeoutMs);
  const sitemapValid = sitemapRes.ok && /<(urlset|sitemapindex)\b/i.test(sitemapRes.text);
  const sitemapUrlCount = sitemapValid ? (sitemapRes.text.match(/<loc>/gi) || []).length : 0;

  // Multi-page commercial crawl (Home + up to maxExtraPages discovered from sitemap & nav)
  const extraUrls = homeRes.ok ? selectKeySubpages(origin, home.navLinks, sitemapValid ? sitemapRes.text : "", maxExtraPages) : [];
  const extraResults = await Promise.all(
    extraUrls.map(async (u) => {
      const r = await fetchSafe(u, timeoutMs);
      const parsed = parseHtmlPage(r.text || "", origin, r.finalUrl || u);
      return { ...parsed, httpStatus: r.status, responseMs: r.ms };
    })
  );

  const auditedPages = [
    { ...home, httpStatus: homeRes.status, responseMs: homeRes.ms },
    ...extraResults
  ];

  // Aggregate site-wide JSON-LD types & Entity Trust Graph across ALL audited pages (eliminates single-page false positives!)
  const siteTypes = new Set();
  const siteSameAs = new Set();
  let siteJsonLdCount = 0;
  let siteInvalidJsonLd = 0;
  let siteHasContactPoint = false;
  let siteHasAddressOrArea = false;
  let siteHasPricingSignal = false;
  let siteQuestionHeadings = 0;

  for (const p of auditedPages) {
    if (p.httpStatus !== 200) continue;
    p.jsonLdTypes.forEach((t) => siteTypes.add(t));
    p.sameAs.forEach((u) => siteSameAs.add(u));
    siteJsonLdCount += p.jsonLdCount;
    siteInvalidJsonLd += p.invalidJsonLdCount;
    if (p.hasContactPoint) siteHasContactPoint = true;
    if (p.hasAddressOrArea) siteHasAddressOrArea = true;
    if (p.hasExplicitPricingSignal) siteHasPricingSignal = true;
    siteQuestionHeadings += p.questionHeadingCount;
  }

  const typeSetLower = new Set([...siteTypes].map((t) => t.toLowerCase()));
  const hasOrg = ["organization", "localbusiness", "corporation", "medicalclinic", "dentist", "person", "professionalservice", "legalservice"].some((t) => typeSetLower.has(t));
  const hasOffer = ["product", "softwareapplication", "service", "webapplication", "offer", "offercatalog", "medicalprocedure", "course"].some((t) => typeSetLower.has(t));
  const hasFaq = typeSetLower.has("faqpage");
  const sameAsList = [...siteSameAs];

  if (!robotsPresent) {
    const robotsReason = !robotsRes.ok
      ? `HTTP ${robotsRes.status}`
      : isLikelyHtmlSoft404(robotsRes, "robots.txt")
        ? `HTTP ${robotsRes.status} (HTML soft-404 / redirect to ${robotsRes.finalUrl})`
        : `HTTP ${robotsRes.status} (empty)`;
    addFinding(
      "ROBOTS_MISSING",
      "MEDIUM",
      "AI Crawler Access",
      "Missing or invalid /robots.txt file",
      "Crawlers have no explicit sitemap pointer or clear separation between AI search access and training rules.",
      `GET ${origin}/robots.txt -> ${robotsReason}`,
      "Publish a clean /robots.txt explicitly allowing live AI search bots (OAI-SearchBot, PerplexityBot, Claude-SearchBot) and declaring your Sitemap.",
      `# Live AI Search Bots (Recommended: Allow)\nUser-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n\nSitemap: ${origin}/sitemap.xml`,
      { effort: "15 min", owner: "Developer", phase: "Week 1 (P0)" }
    );
  }

  for (const bot of botMatrix) {
    if (!bot.allowed) {
      addFinding(
        `BOT_BLOCKED_${bot.name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`,
        bot.criticalIfBlocked ? "CRITICAL" : "MEDIUM",
        "AI Crawler Access",
        `${bot.name} (${bot.engine}) is blocked in robots.txt`,
        bot.criticalIfBlocked
          ? `${bot.engine} cannot crawl or cite your website in live buyer search answers.`
          : `Blocks ${bot.role} crawler (${bot.engine}). Confirm this restriction is intentional while keeping live search bots open.`,
        `${origin}/robots.txt (${bot.source}): ${bot.rule}`,
        bot.criticalIfBlocked
          ? `Add an explicit Allow: / rule for ${bot.name} in /robots.txt so ${bot.engine} can cite your pages.`
          : `Confirm whether blocking ${bot.name} (${bot.role}) is intentional; ensure OAI-SearchBot & PerplexityBot remain Allow: /.`,
        bot.criticalIfBlocked ? `User-agent: ${bot.name}\nAllow: /` : `User-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /`,
        { effort: "10 min", owner: "Developer", phase: bot.criticalIfBlocked ? "Week 1 (P0)" : "Week 2-4 (P2)" }
      );
    }
  }

  if (!sitemapValid) {
    addFinding(
      "SITEMAP_MISSING",
      "HIGH",
      "Discovery & Indexing",
      "Missing or invalid XML sitemap",
      "AI search engines and web crawlers struggle to discover deep pricing, service, and FAQ pages.",
      `GET ${sitemapUrl} -> HTTP ${sitemapRes.status}`,
      "Publish a valid /sitemap.xml listing all canonical public pages and reference it inside /robots.txt.",
      `Sitemap: ${origin}/sitemap.xml`,
      { effort: "30 min", owner: "Developer", phase: "Week 1-2 (P1)" }
    );
  }

  // llms.txt & llms-full.txt (honestly scoped: emerging standard, not standalone magic bullet)
  const llmsPresent = !isLikelyHtmlSoft404(llmsRes, "llms.txt") && llmsRes.text.trim().length >= 30;
  const llmsFullPresent = !isLikelyHtmlSoft404(llmsFullRes, "llms-full.txt") && llmsFullRes.text.trim().length >= 30;
  const llmsHasH1 = llmsPresent && /^#\s+\S/m.test(llmsRes.text);
  const llmsLinkCount = llmsPresent ? (llmsRes.text.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length : 0;

  const starterLlms = buildStarterLlmsTxt(host, origin, home, auditedPages);
  const starterJsonLd = buildStarterJsonLd(host, origin, home);

  if (!llmsPresent) {
    const llmsReason = !llmsRes.ok
      ? `HTTP ${llmsRes.status}`
      : isLikelyHtmlSoft404(llmsRes, "llms.txt")
        ? `HTTP ${llmsRes.status} (HTML soft-404 / redirect to ${llmsRes.finalUrl})`
        : `HTTP ${llmsRes.status} (empty/stub: ${llmsRes.text.trim().length} bytes)`;
    addFinding(
      "LLMS_TXT_MISSING",
      "MEDIUM",
      "LLM Readiness Standard (Emerging)",
      "No /llms.txt Markdown index found at domain root",
      "While not a standalone ranking guarantee, /llms.txt gives AI agents and LLM fetchers a clean, low-noise canonical map of your core pages.",
      `GET ${origin}/llms.txt -> ${llmsReason}`,
      "Deploy the included starter /llms.txt file at your domain root (15-minute quick win).",
      starterLlms.split("\n").slice(0, 10).join("\n"),
      { effort: "15 min", owner: "Developer", phase: "Week 1 (P0)" }
    );
  } else if (!llmsHasH1 || llmsLinkCount === 0) {
    addFinding(
      "LLMS_TXT_INCOMPLETE",
      "MEDIUM",
      "LLM Readiness Standard (Emerging)",
      "/llms.txt exists but lacks standard Markdown structure",
      "Without an H1 brand header and structured Markdown links, LLM parsers extract lower-confidence context.",
      `${origin}/llms.txt (H1: ${llmsHasH1 ? "yes" : "no"}, Markdown links: ${llmsLinkCount})`,
      "Format /llms.txt with # Brand Name, a > summary blockquote, and bulleted [Title](URL) links.",
      "",
      { effort: "15 min", owner: "Marketing / Dev", phase: "Week 2-4 (P2)" }
    );
  }

  // SSR vs Empty SPA check across audited pages
  const emptySpaPages = auditedPages.filter((p) => p.httpStatus === 200 && p.isEmptySpaShell);
  if (emptySpaPages.length > 0) {
    addFinding(
      "SPA_EMPTY_HTML",
      "CRITICAL",
      "Crawler Renderability (SSR)",
      `${emptySpaPages.length} of ${auditedPages.length} audited page(s) serve an empty client-side SPA shell (< 45 words in raw HTML)`,
      "Most AI search crawlers (including PerplexityBot and ClaudeBot) do not execute heavy client JavaScript — your pages look blank to them.",
      emptySpaPages.map((p) => `${p.path} (${p.wordCount} words)`).join(", "),
      "Enable Server-Side Rendering (SSR) or Static Site Generation (SSG / pre-rendering) for all public commercial pages.",
      "",
      { effort: "1–3 days", owner: "Developer", phase: "Week 1 (P0)" }
    );
  }

  // Site-wide JSON-LD & Entity Authority (sameAs)
  if (siteInvalidJsonLd > 0) {
    addFinding(
      "JSONLD_SYNTAX_ERROR",
      "HIGH",
      "Structured Data (JSON-LD)",
      "Invalid JSON syntax inside <script type=\"application/ld+json\">",
      "Search engines and AI extractors silently discard malformed JSON-LD blocks.",
      `${siteInvalidJsonLd} malformed JSON-LD script(s) across ${auditedPages.length} audited pages`,
      "Validate and repair JSON-LD syntax using Schema.org Validator before deploying.",
      "",
      { effort: "20 min", owner: "Developer", phase: "Week 1 (P0)" }
    );
  }

  if (siteJsonLdCount === 0) {
    addFinding(
      "JSONLD_MISSING",
      "HIGH",
      "Structured Data & Entity Graph",
      `Zero JSON-LD structured data found across ${auditedPages.length} audited commercial pages`,
      "AI engines must infer your brand identity, services, location, and FAQs from unstructured HTML instead of verified machine-readable facts.",
      `0 application/ld+json scripts found across: ${auditedPages.map((p) => p.path).join(", ")}`,
      "Deploy Organization (with sameAs), WebSite, Service/Product, and FAQPage JSON-LD blocks from the Appendix.",
      `<script type="application/ld+json">\n${starterJsonLd.split("\n").slice(0, 14).join("\n")}\n  ...\n</script>`,
      { effort: "45 min", owner: "Developer", phase: "Week 1-2 (P1)" }
    );
  } else {
    if (!hasOrg) {
      addFinding(
        "JSONLD_NO_ORG",
        "HIGH",
        "Structured Data & Entity Graph",
        "Missing Organization / LocalBusiness JSON-LD entity schema site-wide",
        "Weakens brand entity disambiguation across ChatGPT Search, Perplexity, and Google Knowledge Graph.",
        `Types found across ${auditedPages.length} pages: ${[...siteTypes].join(", ") || "none"}`,
        "Add Organization/LocalBusiness JSON-LD with canonical URL, logo, contactPoint, and sameAs links.",
        "",
        { effort: "30 min", owner: "Developer", phase: "Week 1-2 (P1)" }
      );
    }
    if (sameAsList.length === 0) {
      addFinding(
        "ENTITY_SAMEAS_MISSING",
        "HIGH",
        "Entity Authority (Trust Graph)",
        "No external authority links (sameAs) declared in Organization / LocalBusiness schema",
        "Generative engines cross-verify brand credibility against third-party profiles (LinkedIn, Google Business, G2, GitHub, Crunchbase). Missing sameAs breaks that entity graph.",
        `sameAs count across ${auditedPages.length} audited pages: 0`,
        "Add verified sameAs URLs (LinkedIn, Google Business Profile, G2/Capterra, GitHub, Wikidata) inside your Organization JSON-LD.",
        `"sameAs": [\n  "https://www.linkedin.com/company/your-brand",\n  "https://www.g2.com/products/your-brand"\n]`,
        { effort: "20 min", owner: "Marketing + Dev", phase: "Week 1-2 (P1)" }
      );
    }
    if (!hasOffer) {
      addFinding(
        "JSONLD_NO_OFFER",
        "MEDIUM",
        "Structured Data & Entity Graph",
        `No Product / Service / SoftwareApplication JSON-LD found across ${auditedPages.length} audited pages`,
        "Reduces citation eligibility when buyers ask AI engines for providers, capabilities, or pricing in your category.",
        `Types found across ${auditedPages.length} pages: ${[...siteTypes].slice(0, 10).join(", ") || "none"}`,
        "Add Service / Product / SoftwareApplication JSON-LD on your homepage and pricing/service pages.",
        "",
        { effort: "45 min", owner: "Developer", phase: "Week 2-4 (P2)" }
      );
    }
    if (!hasFaq) {
      addFinding(
        "JSONLD_NO_FAQ",
        "MEDIUM",
        "AI Citability & Direct Answers",
        `No FAQPage JSON-LD schema found across ${auditedPages.length} audited pages`,
        "LLMs heavily favor crisp 40–60 word Q&A blocks backed by FAQPage schema when synthesizing direct buyer answers.",
        `FAQPage schema: MISSING (question-style headings found: ${siteQuestionHeadings})`,
        "Add a 5–8 question commercial FAQ section (pricing, turnaround, differentiation, security) backed by FAQPage JSON-LD.",
        "",
        { effort: "1 hour", owner: "Marketing + Dev", phase: "Week 2-4 (P2)" }
      );
    }
  }

  // Citability & Direct Answer Density Check
  if (homeRes.ok && !home.isEmptySpaShell && !siteHasPricingSignal && siteQuestionHeadings === 0) {
    addFinding(
      "LOW_CITABILITY_SIGNALS",
      "MEDIUM",
      "AI Citability & Direct Answers",
      "Low extractable answer density (no explicit pricing cues or Q&A headings detected across audited pages)",
      "When pages rely on vague marketing slogans instead of concrete facts, scope, and Q&A blocks, LLMs cite competitors with clearer factual answers.",
      `Audited ${auditedPages.length} pages: explicit pricing cues=no, Q&A headings=0`,
      "Add concise factual comparison/scope tables, transparent starting prices (or budget ranges), and direct 40-word answers to buyer questions.",
      "",
      { effort: "2 hours", owner: "Marketing / Founder", phase: "Week 2-4 (P2)" }
    );
  }

  // Metadata & Canonical checks
  if (!home.title || !home.description) {
    addFinding(
      "META_INCOMPLETE",
      "MEDIUM",
      "Semantic HTML & Metadata",
      "Homepage missing <title> or <meta name=\"description\"> tag",
      "AI search citations and preview cards lose crisp entity positioning.",
      `title: ${home.title ? "OK" : "MISSING"}, description: ${home.description ? "OK" : "MISSING"}`,
      "Set a clear 50–60 char <title> and a factual 140–160 char meta description stating exact category and target buyer.",
      "",
      { effort: "15 min", owner: "Marketing / Dev", phase: "Week 1 (P0)" }
    );
  }
  if (!home.canonical) {
    addFinding(
      "CANONICAL_MISSING",
      "MEDIUM",
      "Semantic HTML & Metadata",
      "Homepage missing rel=\"canonical\" link tag",
      "Split URLs (www vs non-www, UTM params) dilute entity authority across crawlers.",
      `No <link rel="canonical"> found on ${origin}/`,
      `Add <link rel="canonical" href="${origin}/" /> inside <head>.`,
      `<link rel="canonical" href="${origin}/" />`,
      { effort: "10 min", owner: "Developer", phase: "Week 1 (P0)" }
    );
  }
  if (home.h1Count === 0) {
    addFinding(
      "H1_MISSING",
      "MEDIUM",
      "Semantic HTML & Metadata",
      "No <h1> headline found in raw initial HTML of homepage",
      "Primary topic hierarchy is ambiguous to deterministic parsers and non-JS crawlers.",
      "0 <h1> elements in initial HTML",
      "Ensure a single clear <h1> in server-rendered HTML declares what the business does in plain language.",
      "",
      { effort: "20 min", owner: "Developer", phase: "Week 1 (P0)" }
    );
  }

  // Optional external 4-engine manual citation benchmark JSON
  let citationBenchmark = null;
  if (options.benchmark && existsSync(resolve(options.benchmark))) {
    try {
      citationBenchmark = JSON.parse(readFileSync(resolve(options.benchmark), "utf8"));
    } catch {}
  }

  // Honest 0-100 AI Search Readiness Score
  const weights = { CRITICAL: 28, HIGH: 13, MEDIUM: 6, LOW: 2 };
  const deductions = findings.reduce((acc, f) => acc + (weights[f.severity] || 5), 0);
  const score = Math.max(0, Math.min(100, 100 - deductions));

  const counts = {
    CRITICAL: findings.filter((f) => f.severity === "CRITICAL").length,
    HIGH: findings.filter((f) => f.severity === "HIGH").length,
    MEDIUM: findings.filter((f) => f.severity === "MEDIUM").length,
    TOTAL: findings.length
  };

  let verdict = "AI-READY";
  if (counts.CRITICAL > 0 || score < 45) verdict = "INVISIBLE";
  else if (score < 80 || counts.HIGH > 0) verdict = "PARTIAL";

  const sevRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  findings.sort((a, b) => (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9));

  return {
    scanner: "DevelopOss AI Search & GEO Readiness Scanner",
    version: "2.0.0",
    mode: "READ_ONLY_PUBLIC_URL_MULTIPAGE",
    scannedAt: new Date().toISOString(),
    target: {
      inputUrl,
      origin,
      host,
      finalUrl: homeRes.finalUrl,
      httpStatus: homeRes.status,
      responseMs: homeRes.ms,
      https: homeRes.finalUrl.startsWith("https://"),
      wafBlocked
    },
    score,
    verdict,
    counts,
    checks: {
      robotsTxt: { present: robotsPresent, status: robotsRes.status, sitemapsDeclared: robotsParsed.sitemaps },
      aiBots: botMatrix,
      llmsTxt: { present: llmsPresent, status: llmsRes.status, hasH1: llmsHasH1, linkCount: llmsLinkCount },
      llmsFullTxt: { present: llmsFullPresent, status: llmsFullRes.status },
      sitemap: { url: sitemapUrl, valid: sitemapValid, status: sitemapRes.status, urlCount: sitemapUrlCount },
      siteWideEntity: {
        pagesAudited: auditedPages.length,
        jsonLdCount: siteJsonLdCount,
        invalidJsonLdCount: siteInvalidJsonLd,
        jsonLdTypes: [...siteTypes],
        hasOrgSchema: hasOrg,
        hasOfferSchema: hasOffer,
        hasFaqSchema: hasFaq,
        sameAsCount: sameAsList.length,
        sameAs: sameAsList,
        hasContactPoint: siteHasContactPoint,
        hasAddressOrArea: siteHasAddressOrArea,
        hasExplicitPricingSignal: siteHasPricingSignal,
        questionHeadingCount: siteQuestionHeadings
      },
      homepage: {
        title: home.title,
        description: home.description,
        canonical: home.canonical,
        htmlLang: home.htmlLang,
        h1: home.h1,
        h1Count: home.h1Count,
        h2Count: home.h2Count,
        wordCount: home.wordCount,
        isEmptySpaShell: home.isEmptySpaShell,
        jsonLdCount: siteJsonLdCount,
        jsonLdTypes: [...siteTypes],
        hasOrgSchema: hasOrg,
        hasOfferSchema: hasOffer,
        hasFaqSchema: hasFaq
      }
    },
    auditedPages: auditedPages.map((p) => ({
      url: p.url,
      path: p.path,
      httpStatus: p.httpStatus,
      responseMs: p.responseMs,
      wordCount: p.wordCount,
      isEmptySpaShell: p.isEmptySpaShell,
      h1: p.h1,
      hasCanonical: Boolean(p.canonical),
      jsonLdCount: p.jsonLdCount,
      jsonLdTypes: p.jsonLdTypes,
      questionHeadingCount: p.questionHeadingCount,
      hasExplicitPricingSignal: p.hasExplicitPricingSignal
    })),
    citationBenchmark,
    findings,
    starters: {
      llmsTxt: starterLlms,
      jsonLd: starterJsonLd
    }
  };
}

// CLI execution
const isDirectRun = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (isDirectRun) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.url) {
    console.error('Usage: node geo_audit.mjs --url="https://example.com" [--out="./geo-report.json"] [--max-pages=4] [--benchmark="./bench.json"] [--json]');
    process.exit(2);
  }
  const report = await auditWebsiteGeo(args.url, { timeout: args.timeout, maxPages: args["max-pages"], benchmark: args.benchmark });
  if (args.out) {
    const outPath = resolve(args.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("=".repeat(72));
    console.log(`DevelopOss AI Search & GEO Readiness Audit v${report.version}`);
    console.log(`Target:   ${report.target.origin} (HTTP ${report.target.httpStatus}, ${report.target.responseMs}ms)`);
    console.log(`Audited:  ${report.auditedPages.length} page(s): ${report.auditedPages.map((p) => p.path).join(", ")}`);
    console.log(`Score:    ${report.score}/100  |  Verdict: ${report.verdict}`);
    console.log(`Entity:   JSON-LD=${report.checks.siteWideEntity.jsonLdCount} | sameAs=${report.checks.siteWideEntity.sameAsCount} | Org=${report.checks.siteWideEntity.hasOrgSchema} | Offer=${report.checks.siteWideEntity.hasOfferSchema} | FAQ=${report.checks.siteWideEntity.hasFaqSchema}`);
    console.log(`Issues:   CRITICAL=${report.counts.CRITICAL} | HIGH=${report.counts.HIGH} | MEDIUM=${report.counts.MEDIUM}`);
    console.log("-".repeat(72));
    for (const f of report.findings) {
      console.log(`[${f.severity}] ${f.id} (${f.phase} · ${f.effort}) — ${f.title}`);
      console.log(`   Evidence: ${f.evidence}`);
    }
    console.log("=".repeat(72));
  }
}
