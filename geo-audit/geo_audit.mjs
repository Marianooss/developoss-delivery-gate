#!/usr/bin/env node
/**
 * DevelopOss AI Search & GEO Readiness Scanner (v1.0.0)
 * Strictly READ-ONLY public-URL diagnostic ($0 AI tokens).
 *
 * Audits any public website for Generative Engine Optimization (GEO) readiness:
 *  - robots.txt access for AI search bots (OAI-SearchBot, PerplexityBot, ClaudeBot, GPTBot, Google-Extended)
 *  - /llms.txt & /llms-full.txt standard compliance (detects soft-404 HTML traps)
 *  - /sitemap.xml reachability & URL count
 *  - JSON-LD Schema extraction & entity coverage (Organization, WebSite, Product/Service/SoftwareApplication, FAQPage)
 *  - SSR vs Empty SPA Shell detection & semantic HTML metadata
 *  - Auto-drafts a starter /llms.txt and JSON-LD block tailored to the scanned site
 *
 * Usage:
 *   node geo_audit.mjs --url="https://example.com" [--out="./geo-report.json"] [--timeout=12000] [--json]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const AI_BOTS = [
  { name: "OAI-SearchBot", engine: "ChatGPT Search", role: "search", criticalIfBlocked: true },
  { name: "PerplexityBot", engine: "Perplexity AI", role: "search", criticalIfBlocked: true },
  { name: "Claude-SearchBot", engine: "Claude Search", role: "search", criticalIfBlocked: false },
  { name: "ClaudeBot", engine: "Anthropic / Claude", role: "crawler", criticalIfBlocked: false },
  { name: "GPTBot", engine: "OpenAI", role: "training", criticalIfBlocked: false },
  { name: "Google-Extended", engine: "Google Gemini / AI", role: "ai", criticalIfBlocked: false }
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
    if (key === "sitemap" && val) {
      sitemaps.push(val);
    } else if (key === "user-agent") {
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
    // Evaluate root "/" access using longest-match precedence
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

function parseHomepage(html, origin) {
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

  // Extract JSON-LD blocks
  const jsonLdTypes = new Set();
  const jsonLdBlocks = [];
  let invalidJsonLdCount = 0;

  const collectTypes = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(collectTypes); return; }
    if (typeof node["@type"] === "string") jsonLdTypes.add(node["@type"]);
    else if (Array.isArray(node["@type"])) node["@type"].forEach((t) => typeof t === "string" && jsonLdTypes.add(t));
    for (const val of Object.values(node)) {
      if (val && typeof val === "object") collectTypes(val);
    }
  };

  for (const m of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const rawJson = m[1].trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      collectTypes(parsed);
      jsonLdBlocks.push(parsed);
    } catch {
      invalidJsonLdCount++;
    }
  }

  // Extract clean commercial/content internal navigation links for starter llms.txt
  const NOISE_NAV_RE = /(login|log in|sign in|sign up|signup|register|privacy|terms|cookie|legal|cart|checkout|account|dashboard|forgot|reset|status|mailto:|tel:|javascript:|^en$|^es$|^fr$|^de$)/i;
  const PRIORITY_NAV_RE = /(pricing|features|services|servicios|product|producto|solutions|soluciones|docs|documentation|about|nosotros|faq|cases|casos|blog|contact|contacto|agents|platform|enterprise)/i;
  const navCandidates = [];
  const seenUrls = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].trim();
    const label = stripTags(m[2]).slice(0, 60);
    if (!label || label.length < 3 || NOISE_NAV_RE.test(label) || NOISE_NAV_RE.test(href)) continue;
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
  const navLinks = navCandidates.slice(0, 10).map(({ label, url }) => ({ label, url }));

  // Visible text word count (strip scripts, styles, svg, noscript)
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

  return {
    title,
    description,
    ogTitle,
    ogDesc,
    ogImage,
    canonical,
    htmlLang,
    h1s: h1s.slice(0, 5),
    h2s: h2s.slice(0, 12),
    wordCount,
    isEmptySpaShell,
    jsonLdCount: jsonLdBlocks.length,
    invalidJsonLdCount,
    jsonLdTypes: [...jsonLdTypes],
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

function buildStarterLlmsTxt(host, origin, home) {
  const brand = (home.title.split(/[|–—-]/)[0] || host).trim();
  const summary = home.description || home.ogDesc || `${brand} official website and product documentation.`;
  const linkLines = home.navLinks.length
    ? home.navLinks.slice(0, 8).map((l) => `- [${l.label}](${l.url})`).join("\n")
    : `- [Home](${origin}/)\n- [About](${origin}/about)\n- [Contact](${origin}/contact)`;

  return [
    `# ${brand}`,
    "",
    `> ${summary}`,
    "",
    "## Core Pages",
    linkLines,
    "",
    "## Key Topics",
    ...(home.h2s.length
      ? home.h2s.slice(0, 6).map((h) => `- ${h}`)
      : ["- Core services, pricing, and technical capabilities"]),
    "",
    "## Contact & Canonical Domain",
    `- Website: ${origin}/`,
    `- Sitemap: ${origin}/sitemap.xml`,
    ""
  ].join("\n");
}

function buildStarterJsonLd(host, origin, home) {
  const brand = (home.title.split(/[|–—-]/)[0] || host).trim();
  const obj = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        "name": brand,
        "url": `${origin}/`,
        ...(home.ogImage ? { "logo": home.ogImage } : {}),
        "description": home.description || home.ogDesc || `${brand} official site.`
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        "url": `${origin}/`,
        "name": brand,
        "publisher": { "@id": `${origin}/#organization` }
      }
    ]
  };
  return JSON.stringify(obj, null, 2);
}

export async function auditWebsiteGeo(targetUrl, options = {}) {
  const timeoutMs = Number(options.timeout || 12000);
  const { inputUrl, origin, host } = normalizeBaseUrl(targetUrl);

  const [homeRes, robotsRes, llmsRes, llmsFullRes] = await Promise.all([
    fetchSafe(inputUrl, timeoutMs),
    fetchSafe(`${origin}/robots.txt`, timeoutMs),
    fetchSafe(`${origin}/llms.txt`, timeoutMs),
    fetchSafe(`${origin}/llms-full.txt`, timeoutMs)
  ]);

  const findings = [];
  const addFinding = (id, severity, category, title, impact, evidence, action, fixSnippet = "") => {
    findings.push({ id, severity, category, title, impact, evidence, action, fixSnippet });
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
        ? "Strict WAF rules can accidentally block AI search crawlers (OAI-SearchBot, PerplexityBot, ClaudeBot) unless explicitly allowlisted."
        : "AI search crawlers cannot read or index the website at all.",
      homeRes.error || `HTTP ${homeRes.status} from ${homeRes.finalUrl}`,
      wafBlocked
        ? "Verify Cloudflare/WAF Bot Management rules explicitly allow verified AI search bots (OAI-SearchBot, PerplexityBot, Claude-SearchBot)."
        : "Verify DNS, TLS certificate, WAF bot rules, and server uptime before running GEO optimization."
    );
  }

  const home = parseHomepage(homeRes.text || "", origin);

  // Robots.txt analysis
  const robotsPresent = robotsRes.ok && !isLikelyHtmlSoft404(robotsRes, "robots.txt");
  const robotsParsed = robotsPresent ? parseRobotsTxt(robotsRes.text) : parseRobotsTxt("");
  const botMatrix = AI_BOTS.map((b) => {
    const evalRes = robotsParsed.evaluateBot(b.name);
    return { ...b, ...evalRes };
  });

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
      "Crawlers have no explicit sitemap pointer or clear AI search access policy.",
      `GET ${origin}/robots.txt -> ${robotsReason}`,
      "Publish a clean /robots.txt explicitly allowing OAI-SearchBot, PerplexityBot, and Claude-SearchBot with a Sitemap directive.",
      `User-agent: OAI-SearchBot\nAllow: /\n\nUser-agent: PerplexityBot\nAllow: /\n\nUser-agent: Claude-SearchBot\nAllow: /\n\nSitemap: ${origin}/sitemap.xml`
    );
  }

  for (const bot of botMatrix) {
    if (!bot.allowed) {
      addFinding(
        `BOT_BLOCKED_${bot.name.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`,
        bot.criticalIfBlocked ? "CRITICAL" : "HIGH",
        "AI Crawler Access",
        `${bot.name} (${bot.engine}) is blocked in robots.txt`,
        `${bot.engine} cannot crawl or cite your website in live AI search answers.`,
        `${origin}/robots.txt (${bot.source}): ${bot.rule}`,
        `Add an explicit Allow rule for ${bot.name} in /robots.txt so AI search engines can cite your pages.`,
        `User-agent: ${bot.name}\nAllow: /`
      );
    }
  }

  // Sitemap analysis
  const sitemapUrl = robotsParsed.sitemaps[0] || `${origin}/sitemap.xml`;
  const sitemapRes = await fetchSafe(sitemapUrl, timeoutMs);
  const sitemapValid = sitemapRes.ok && /<(urlset|sitemapindex)\b/i.test(sitemapRes.text);
  const sitemapUrlCount = sitemapValid ? (sitemapRes.text.match(/<loc>/gi) || []).length : 0;

  if (!sitemapValid) {
    addFinding(
      "SITEMAP_MISSING",
      "HIGH",
      "Discovery & Indexing",
      "Missing or invalid XML sitemap",
      "AI search engines and web crawlers struggle to discover deep service, pricing, and documentation pages.",
      `GET ${sitemapUrl} -> HTTP ${sitemapRes.status}`,
      "Publish a valid /sitemap.xml listing all canonical public pages and reference it inside /robots.txt.",
      `Sitemap: ${origin}/sitemap.xml`
    );
  }

  // llms.txt & llms-full.txt analysis
  const llmsPresent = !isLikelyHtmlSoft404(llmsRes, "llms.txt") && llmsRes.text.trim().length >= 30;
  const llmsFullPresent = !isLikelyHtmlSoft404(llmsFullRes, "llms-full.txt") && llmsFullRes.text.trim().length >= 30;
  const llmsHasH1 = llmsPresent && /^#\s+\S/m.test(llmsRes.text);
  const llmsLinkCount = llmsPresent ? (llmsRes.text.match(/\[[^\]]+\]\(https?:\/\/[^)]+\)/g) || []).length : 0;

  const starterLlms = buildStarterLlmsTxt(host, origin, home);
  const starterJsonLd = buildStarterJsonLd(host, origin, home);

  if (!llmsPresent) {
    const llmsReason = !llmsRes.ok
      ? `HTTP ${llmsRes.status}`
      : isLikelyHtmlSoft404(llmsRes, "llms.txt")
        ? `HTTP ${llmsRes.status} (HTML soft-404 / redirect to ${llmsRes.finalUrl})`
        : `HTTP ${llmsRes.status} (empty/stub: ${llmsRes.text.trim().length} bytes)`;
    addFinding(
      "LLMS_TXT_MISSING",
      "HIGH",
      "LLM Readiness Standard",
      "No /llms.txt file found at domain root",
      "LLMs and agent crawlers have no curated Markdown index of your core services, positioning, and canonical pages.",
      `GET ${origin}/llms.txt -> ${llmsReason}`,
      "Deploy a clean Markdown /llms.txt file at the root of your domain summarizing your brand, offerings, and canonical links.",
      starterLlms.split("\n").slice(0, 12).join("\n")
    );
  } else if (!llmsHasH1 || llmsLinkCount === 0) {
    addFinding(
      "LLMS_TXT_INCOMPLETE",
      "MEDIUM",
      "LLM Readiness Standard",
      "/llms.txt exists but lacks standard Markdown structure",
      "Without an H1 brand header and structured Markdown links, LLM parsers extract lower-confidence context.",
      `${origin}/llms.txt (H1: ${llmsHasH1 ? "yes" : "no"}, Markdown links: ${llmsLinkCount})`,
      "Format /llms.txt with # Brand Name, a > summary blockquote, and bulleted [Title](URL) links."
    );
  }

  // SSR vs Empty SPA check
  if (homeRes.ok && home.isEmptySpaShell) {
    addFinding(
      "SPA_EMPTY_HTML",
      "CRITICAL",
      "Crawler Renderability",
      "Homepage serves an empty client-side SPA shell (< 60 visible words in raw HTML)",
      "Many AI crawlers (including PerplexityBot and ClaudeBot) do not execute client-side JavaScript — your site looks completely blank to them.",
      `Raw HTML visible word count: ${home.wordCount} words`,
      "Enable Server-Side Rendering (SSR) or Static Site Generation (SSG / pre-rendering) for all public marketing pages."
    );
  } else if (homeRes.ok && home.wordCount < 120) {
    addFinding(
      "THIN_HOMEPAGE_CONTENT",
      "MEDIUM",
      "AI Citability & Content Depth",
      "Homepage has thin extractable text (< 120 words)",
      "Generative engines favor pages with concrete entity definitions, clear offers, and direct factual answers.",
      `Extracted visible words: ${home.wordCount}`,
      "Add concise, factual answer blocks explaining who you serve, exact services/pricing, and 3-5 real FAQs."
    );
  }

  // JSON-LD Entity Schema check
  const typeSetLower = new Set(home.jsonLdTypes.map((t) => t.toLowerCase()));
  const hasOrg = ["organization", "localbusiness", "corporation", "medicalclinic", "person", "professionalservice"].some((t) => typeSetLower.has(t));
  const hasOffer = ["product", "softwareapplication", "service", "webapplication", "offer", "course"].some((t) => typeSetLower.has(t));
  const hasFaq = typeSetLower.has("faqpage");

  if (home.invalidJsonLdCount > 0) {
    addFinding(
      "JSONLD_SYNTAX_ERROR",
      "HIGH",
      "Structured Data (JSON-LD)",
      "Invalid JSON syntax inside <script type=\"application/ld+json\">",
      "Search and AI parsers silently discard malformed JSON-LD blocks.",
      `${home.invalidJsonLdCount} malformed JSON-LD script block(s) on ${origin}/`,
      "Validate and repair JSON-LD syntax using Schema.org validator before deploying."
    );
  }

  if (home.jsonLdCount === 0) {
    addFinding(
      "JSONLD_MISSING",
      "HIGH",
      "Structured Data (JSON-LD)",
      "Zero JSON-LD structured data found on homepage",
      "AI models must guess your entity identity, services, location, and pricing from raw HTML instead of verified structured facts.",
      `0 application/ld+json scripts found on ${origin}/`,
      "Add Organization + WebSite + Service/Product JSON-LD blocks inside <head>.",
      `<script type="application/ld+json">\n${starterJsonLd}\n</script>`
    );
  } else {
    if (!hasOrg) {
      addFinding(
        "JSONLD_NO_ORG",
        "MEDIUM",
        "Structured Data (JSON-LD)",
        "Missing Organization / LocalBusiness JSON-LD entity schema",
        "Weakens brand entity disambiguation across ChatGPT, Perplexity, and Google Knowledge Graph.",
        `Found types: ${home.jsonLdTypes.join(", ") || "none"}`,
        "Add an Organization or LocalBusiness schema linking your official domain, logo, and social profiles (sameAs)."
      );
    }
    if (!hasOffer && !hasFaq) {
      addFinding(
        "JSONLD_NO_OFFER_OR_FAQ",
        "MEDIUM",
        "Structured Data (JSON-LD)",
        "Missing Product/Service or FAQPage JSON-LD schema",
        "Reduces direct answer eligibility when buyers ask AI engines for providers, pricing, or comparisons in your category.",
        `Found types: ${home.jsonLdTypes.join(", ") || "none"}`,
        "Add Service/Product/SoftwareApplication and FAQPage schema on your primary landing pages."
      );
    }
  }

  // Metadata & Canonical checks
  if (!home.title || !home.description) {
    addFinding(
      "META_INCOMPLETE",
      "MEDIUM",
      "Semantic HTML & Metadata",
      "Missing <title> or <meta name=\"description\"> tag",
      "AI search snippets and link previews lose crisp entity positioning.",
      `title: ${home.title ? "OK" : "MISSING"}, description: ${home.description ? "OK" : "MISSING"}`,
      "Set a specific 50-60 char <title> and a factual 140-160 char meta description stating exact value proposition."
    );
  }
  if (!home.canonical) {
    addFinding(
      "CANONICAL_MISSING",
      "MEDIUM",
      "Semantic HTML & Metadata",
      "Missing rel=\"canonical\" link tag",
      "Split URLs (www vs non-www, query params) dilute entity authority across crawlers.",
      `No <link rel="canonical"> found on ${origin}/`,
      `Add <link rel="canonical" href="${origin}/" /> inside <head>.`,
      `<link rel="canonical" href="${origin}/" />`
    );
  }
  if (home.h1s.length === 0) {
    addFinding(
      "H1_MISSING",
      "MEDIUM",
      "Semantic HTML & Metadata",
      "No <h1> headline found in raw HTML",
      "Primary topic hierarchy is unclear to deterministic parsers.",
      "0 <h1> elements in initial HTML",
      "Ensure a single clear <h1> declares what the company does in plain language."
    );
  }

  // Calculate honest 0-100 AI Search Readiness Score
  const weights = { CRITICAL: 28, HIGH: 14, MEDIUM: 6, LOW: 2 };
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
    version: "1.0.0",
    mode: "READ_ONLY_PUBLIC_URL",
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
      homepage: {
        title: home.title,
        description: home.description,
        canonical: home.canonical,
        htmlLang: home.htmlLang,
        h1: home.h1s[0] || "",
        h1Count: home.h1s.length,
        h2Count: home.h2s.length,
        wordCount: home.wordCount,
        isEmptySpaShell: home.isEmptySpaShell,
        jsonLdCount: home.jsonLdCount,
        invalidJsonLdCount: home.invalidJsonLdCount,
        jsonLdTypes: home.jsonLdTypes,
        hasOrgSchema: hasOrg,
        hasOfferSchema: hasOffer,
        hasFaqSchema: hasFaq
      }
    },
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
    console.error('Usage: node geo_audit.mjs --url="https://example.com" [--out="./geo-report.json"] [--json]');
    process.exit(2);
  }
  const report = await auditWebsiteGeo(args.url, { timeout: args.timeout });
  if (args.out) {
    const outPath = resolve(args.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  }
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log("=".repeat(68));
    console.log(`DevelopOss AI Search & GEO Readiness Audit v${report.version}`);
    console.log(`Target:  ${report.target.origin} (HTTP ${report.target.httpStatus}, ${report.target.responseMs}ms)`);
    console.log(`Score:   ${report.score}/100  |  Verdict: ${report.verdict}`);
    console.log(`Checks:  robots.txt=${report.checks.robotsTxt.present ? "OK" : "MISSING"} | llms.txt=${report.checks.llmsTxt.present ? "OK" : "MISSING"} | sitemap=${report.checks.sitemap.valid ? `OK(${report.checks.sitemap.urlCount})` : "MISSING"} | JSON-LD=${report.checks.homepage.jsonLdCount} (${report.checks.homepage.jsonLdTypes.join(", ") || "none"})`);
    console.log(`Issues:  CRITICAL=${report.counts.CRITICAL} | HIGH=${report.counts.HIGH} | MEDIUM=${report.counts.MEDIUM}`);
    console.log("-".repeat(68));
    for (const f of report.findings) {
      console.log(`[${f.severity}] ${f.id} — ${f.title}`);
      console.log(`   Evidence: ${f.evidence}`);
    }
    console.log("=".repeat(68));
  }
}
