#!/usr/bin/env node
/**
 * DevelopOss Client Report Generator (v2.1.0)
 * Produces an executive-ready, standalone HTML report (print-to-PDF ready) + Markdown summary
 * in English (--lang=en) or Spanish (--lang=es) for two Solutions Architect deliverables:
 *   1. --mode=triage     (from triage_scan.mjs JSON output — includes code snippets, fix patches, npm audit & out-of-scope)
 *   2. --mode=blueprint  (from blueprint-data.json — includes SVG Architecture Diagram, Data Model/RLS, Permissions & API Contracts)
 *
 * Optional brand logo:
 *   --logo="C:/path/to/developosslogo.PNG"
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const eq = a.indexOf("=");
    if (eq !== -1) {
      out[a.slice(2, eq)] = a.slice(eq + 1);
    } else {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        out[key] = next;
        i++;
      } else {
        out[key] = true;
      }
    }
  }
  return out;
}

const I18N = {
  en: {
    triageSubtitle: "Pre-Launch Technical & Security Triage Report (Read-Only)",
    blueprintSubtitle: "Dev-Ready System Architecture & Specification Blueprint",
    preparedFor: "Prepared for",
    project: "Project",
    date: "Date",
    verdictLabel: "Release Readiness Verdict",
    verdictDesc: {
      GO: "No blocking triage risks detected. Proceed to developer QA and launch checklist.",
      CONDITIONAL: "Non-blocking gaps detected. Address high/medium items before scaling traffic.",
      "NO-GO": "Blocking security or integrity risks detected. Do NOT launch to production until fixed."
    },
    readOnlyBadge: "READ-ONLY DIAGNOSTIC — Zero client code was modified",
    blueprintBadge: "SOLUTIONS ARCHITECTURE DELIVERABLE — Ready for Developer Handoff",
    execSummary: "Executive Summary",
    metricsCritical: "Critical (Blocks Launch)",
    metricsHigh: "High Priority",
    metricsMedium: "Medium Priority",
    metricsFiles: "Files Inspected",
    repoHealth: "Repository Readiness & Dependency Audit",
    depAuditLabel: "Dependency Security (npm audit)",
    depAuditStatus: {
      COMPLETED: "Checked",
      SKIPPED_NO_LOCKFILE: "Skipped (no package-lock.json — developer should lock & run npm audit)",
      SKIPPED: "Skipped",
      UNAVAILABLE: "Offline / unavailable (run npm audit --omit=dev locally)"
    },
    findingsTitle: "Prioritized Risk Findings & Developer Fix Patches",
    noFindings: "No blocking or high-priority automated triage issues were detected in the scanned files.",
    colSeverity: "Severity",
    colLocation: "Location & Evidence",
    colImpact: "Business Impact",
    colAction: "Action & Fix Example for Developer",
    detectedCodeLabel: "Detected snippet:",
    fixPatchLabel: "Recommended fix pattern:",
    unverifiedTitle: "Explicitly Out of Scope / Requires Staging Verification",
    unverifiedList: [
      "Live dynamic penetration testing (DAST) against a deployed staging or production URL.",
      "Cloud provider IAM console roles, DNS/TLS settings, and live DB grants outside SQL migrations.",
      "Runtime performance & concurrency behavior under load (requires staging load tests)."
    ],
    scopeTitle: "Scope & Methodology Notice",
    scopeTextTriage: "This engagement is strictly a read-only diagnostic and architectural triage. DevelopOss did not alter production code, databases, or cloud credentials. Your engineering team should implement and test each recommended fix in a staging environment before deploying.",
    scopeTextBlueprint: "This blueprint defines product scope, system architecture, data ownership, role permissions, API contracts, and phased milestones so your development team or agency can estimate accurately and build without costly rework.",
    archDiagramTitle: "High-Level System Architecture & Security Boundaries",
    stackTitle: "Recommended Stack & Trade-offs",
    dataModelTitle: "Logical Data Model & Tenant Isolation (RLS)",
    permissionsTitle: "Role & Permissions Matrix",
    apiContractsTitle: "Core API & Webhook Contracts",
    milestonesTitle: "Phased Developer Handoff Roadmap",
    costTitle: "Estimated Monthly Infrastructure Cost (FinOps)",
    risksTitle: "Top Architectural Risks & Mitigations",
    decisionsTitle: "Open Decisions for Founder Sign-Off",
    bpCols: {
      layer: "Layer", choice: "Recommended Choice", rationale: "Rationale & Trade-offs",
      table: "Table / Entity", columns: "Key Columns", ownership: "Owner & RLS Rule",
      role: "Role", read: "Read Access", write: "Write Access", admin: "Admin / Billing",
      endpoint: "Endpoint / Trigger", auth: "Auth / Verification", contract: "Payload & Behavior",
      phase: "Phase", deliverables: "Deliverables", effort: "Est. Effort", done: "Definition of Done",
      tier: "Scale Tier", cost: "Est. Monthly Cost", assumptions: "Assumptions",
      risk: "Risk", mitigation: "Mitigation"
    },
    chipOk: "PASS",
    chipMissing: "MISSING",
    footer: "Prepared by DevelopOss — Solutions Architecture & Delivery Governance · developoss.com"
  },
  es: {
    triageSubtitle: "Informe de Triage Técnico y de Seguridad Pre-Lanzamiento (Solo Lectura)",
    blueprintSubtitle: "Arquitectura de Sistema y Especificación Lista para Desarrollo",
    preparedFor: "Preparado para",
    project: "Proyecto",
    date: "Fecha",
    verdictLabel: "Dictamen de Preparación para Lanzamiento",
    verdictDesc: {
      GO: "No se detectaron riesgos bloqueantes. Se puede avanzar al QA final y lanzamiento.",
      CONDITIONAL: "Se detectaron brechas no bloqueantes. Conviene resolver los puntos altos/medios antes de escalar.",
      "NO-GO": "Se detectaron riesgos críticos de seguridad o integridad. NO lanzar a producción hasta corregirlos."
    },
    readOnlyBadge: "DIAGNÓSTICO DE SOLO LECTURA — No se modificó el código del cliente",
    blueprintBadge: "ENTREGABLE DE ARQUITECTURA DE SOLUCIONES — Listo para Equipo de Desarrollo",
    execSummary: "Resumen Ejecutivo",
    metricsCritical: "Críticos (Bloquean Lanzamiento)",
    metricsHigh: "Prioridad Alta",
    metricsMedium: "Prioridad Media",
    metricsFiles: "Archivos Inspeccionados",
    repoHealth: "Salud del Repositorio y Auditoría de Dependencias",
    depAuditLabel: "Seguridad de Dependencias (npm audit)",
    depAuditStatus: {
      COMPLETED: "Verificado",
      SKIPPED_NO_LOCKFILE: "Omitido (sin package-lock.json — el dev debe generar lockfile y correr npm audit)",
      SKIPPED: "Omitido",
      UNAVAILABLE: "Sin conexión / no disponible (correr npm audit --omit=dev en local)"
    },
    findingsTitle: "Hallazgos Priorizados y Parches de Corrección para el Programador",
    noFindings: "No se detectaron hallazgos críticos, altos ni medios en el escaneo automático.",
    colSeverity: "Severidad",
    colLocation: "Ubicación y Evidencia",
    colImpact: "Impacto de Negocio",
    colAction: "Acción y Ejemplo de Fix para el Dev",
    detectedCodeLabel: "Código detectado:",
    fixPatchLabel: "Patrón de corrección sugerido:",
    unverifiedTitle: "Fuera de Alcance Explícito / Requiere Verificación en Staging",
    unverifiedList: [
      "Pruebas dinámicas de penetración en vivo (DAST) contra una URL desplegada en staging o producción.",
      "Permisos IAM de consola cloud, DNS/TLS y roles de base de datos fuera de las migraciones SQL.",
      "Rendimiento y concurrencia real bajo carga (requiere tests de carga en staging)."
    ],
    scopeTitle: "Alcance y Metodología",
    scopeTextTriage: "Este informe corresponde a un diagnóstico y triage arquitectónico estrictamente de solo lectura. DevelopOss no modificó código de producción, bases de datos ni credenciales. Tu equipo técnico debe implementar y validar cada corrección en staging antes de desplegar.",
    scopeTextBlueprint: "Este blueprint define alcance funcional, arquitectura técnica, modelo de datos con RLS, matriz de permisos, contratos de API y fases de construcción para que tu programador o agencia estime con precisión y construya sin retrabajo costoso.",
    archDiagramTitle: "Arquitectura de Sistema de Alto Nivel y Fronteras de Seguridad",
    stackTitle: "Stack Recomendado y Criterios de Decisión",
    dataModelTitle: "Modelo Lógico de Datos y Aislamiento por Cliente (RLS)",
    permissionsTitle: "Matriz de Roles y Permisos",
    apiContractsTitle: "Contratos Clave de API y Webhooks",
    milestonesTitle: "Hoja de Ruta por Fases (Handoff a Desarrollo)",
    costTitle: "Estimación de Costo Mensual de Infraestructura (FinOps)",
    risksTitle: "Principales Riesgos de Arquitectura y Mitigaciones",
    decisionsTitle: "Decisiones Abiertas para Aprobación del Founder",
    bpCols: {
      layer: "Capa", choice: "Elección Recomendada", rationale: "Criterio y Trade-offs",
      table: "Tabla / Entidad", columns: "Columnas Clave", ownership: "Dueño y Regla RLS",
      role: "Rol", read: "Lectura", write: "Escritura", admin: "Admin / Cobros",
      endpoint: "Endpoint / Disparador", auth: "Auth / Validación", contract: "Payload y Comportamiento",
      phase: "Fase", deliverables: "Entregables", effort: "Esfuerzo Est.", done: "Criterio de Terminado",
      tier: "Escala", cost: "Costo Mensual Est.", assumptions: "Supuestos",
      risk: "Riesgo", mitigation: "Mitigación"
    },
    chipOk: "OK",
    chipMissing: "FALTA",
    footer: "Elaborado por DevelopOss — Arquitectura de Soluciones y Gobernanza de Entrega · developoss.com"
  }
};

const TRIAGE_ES_MAP = {
  RLS_MISSING: {
    title: "Tabla SQL creada sin Row Level Security (RLS)",
    businessImpact: "Cualquier usuario autenticado o anónimo con acceso a la API podría leer o modificar registros de todos los clientes en esta tabla.",
    developerAction: "Agregar ALTER TABLE ... ENABLE ROW LEVEL SECURITY y políticas de mínimo privilegio (SELECT/INSERT/UPDATE/DELETE) en una migración."
  },
  RLS_PERMISSIVE: {
    title: "Política RLS demasiado permisiva (USING true / WITH CHECK true en escritura)",
    businessImpact: "Las operaciones de escritura (INSERT/UPDATE/DELETE) quedan abiertas a usuarios no autorizados.",
    developerAction: "Restringir la política RLS al dueño del registro o tenant (ej. USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id))."
  },
  AUTH_GUARD_MISSING: {
    title: "Ruta API o Server Action de escritura sin validación visible de sesión/auth",
    businessImpact: "Llamadores sin autenticar pueden modificar datos, corromper registros o generar abuso de API y costos.",
    developerAction: "Verificar la sesión autenticada y la propiedad del recurso (o firma HMAC en webhooks) antes de mutar estado."
  },
  SECRET_HARDCODED: {
    title: "Clave secreta o token privilegiado hardcodeado en el código fuente",
    businessImpact: "Cualquier persona con acceso al repo o bundle puede comprometer cobros, la base de datos o cuentas cloud.",
    developerAction: "Rotar la credencial de inmediato, eliminarla del historial de Git y cargarla mediante process.env en tiempo de ejecución."
  },
  DEP_VULNERABILITY: {
    title: "Vulnerabilidades críticas o altas en dependencias npm",
    businessImpact: "Paquetes desactualizados con exploits públicos pueden permitir ejecución remota de código o robo de datos.",
    developerAction: "Correr npm audit --omit=dev, actualizar los paquetes afectados y re-ejecutar tests en staging."
  },
  ENV_MISSING_EXAMPLE: {
    title: "Variable de entorno usada en código pero ausente en .env.example",
    businessImpact: "Los despliegues a producción o nuevos entornos de desarrollo pueden fallar silenciosamente por configuración no documentada.",
    developerAction: "Documentar la variable (sin valores reales) en .env.example y validarla al iniciar la aplicación."
  },
  MOCK_DATA_LEAK: {
    title: "Datos mock/demo hardcodeados en vista productiva sin bandera de entorno",
    businessImpact: "Clientes reales podrían ver métricas falsas o registros de prueba en producción.",
    developerAction: "Reemplazar por datos reales de base de datos/API o aislar detrás de una variable DEMO_MODE con indicador visible."
  },
  MCP_HARDCODED_TOKEN: {
    title: "Token o credencial en texto plano dentro de configuración MCP / agente IA",
    businessImpact: "Tokens en texto plano en .mcp.json o configs de IDE exponen bases de datos, GitHub, Slack o APIs a cualquiera con acceso al repo.",
    developerAction: "Reemplazar el valor por una referencia de variable de entorno (${VAR}), rotar el token expuesto y excluir secretos locales en .gitignore."
  },
  MCP_INSECURE_TRANSPORT: {
    title: "Servidor MCP remoto configurado sobre HTTP sin cifrar (no localhost)",
    businessImpact: "Las llamadas a herramientas, contexto de clientes y tokens viajan sin cifrar y quedan expuestos a intercepción o tool poisoning.",
    developerAction: "Migrar el endpoint MCP remoto a HTTPS (TLS 1.2+) con autenticación OAuth 2.1 o tokens con mínimo privilegio."
  },
  MCP_UNPINNED_NPX: {
    title: "Servidor MCP ejecutado con npx -y sin versión fijada (riesgo de supply-chain)",
    businessImpact: "Descargar automáticamente la última versión sin fijar permite compromisos upstream o tool poisoning silencioso en cada ejecución.",
    developerAction: "Fijar una versión semver exacta auditada (ej. @paquete@1.2.3) o instalar localmente con lockfile verificado."
  },
  MCP_DANGEROUS_PERMISSION: {
    title: "Permisos autónomos amplios de shell o bypassPermissions activos en config de IA",
    businessImpact: "Un prompt injection indirecto puede ejecutar comandos destructivos locales o en la nube sin aprobación humana.",
    developerAction: "Restringir comandos Bash a prefijos de solo lectura y mantener activa la confirmación humana."
  }
};

const SEV_ES_LABEL = {
  CRITICAL: "CRÍTICO",
  HIGH: "ALTO",
  MEDIUM: "MEDIO"
};

function localizeFinding(f, lang) {
  if (lang !== "es") return { ...f, sevLabel: f.severity };
  const mapped = TRIAGE_ES_MAP[f.id];
  if (!mapped) return { ...f, sevLabel: SEV_ES_LABEL[f.severity] || f.severity };
  return {
    ...f,
    sevLabel: SEV_ES_LABEL[f.severity] || f.severity,
    title: mapped.title,
    businessImpact: mapped.businessImpact,
    developerAction: mapped.developerAction
  };
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function loadLogoHtml(logoPath) {
  if (logoPath && existsSync(logoPath)) {
    const ext = extname(logoPath).toLowerCase();
    const mime = ext === ".svg" ? "image/svg+xml" : ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : "image/png";
    const b64 = readFileSync(logoPath).toString("base64");
    return `<img src="data:${mime};base64,${b64}" alt="DevelopOss" class="brand-logo" />`;
  }
  return `<div class="brand-svg" aria-label="DevelopOss">
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="40" height="40" rx="10" fill="#0F172A"/>
      <path d="M12 12H21C25.9706 12 30 16.0294 30 21C30 25.9706 25.9706 30 21 30H12V12Z" stroke="#38BDF8" stroke-width="2.8"/>
      <circle cx="20.5" cy="21" r="3.5" fill="#38BDF8"/>
    </svg>
  </div>`;
}

function renderArchitectureSvg(flow, lang) {
  const nodes = Array.isArray(flow?.nodes) && flow.nodes.length >= 3
    ? flow.nodes.slice(0, 4)
    : lang === "es"
      ? [
          { title: "Cliente / Web", sub: "Navegador · Portal Público y App" },
          { title: "App & API Layer", sub: "Next.js · Auth Middleware · Zod" },
          { title: "Base de Datos + RLS", sub: "PostgreSQL / Supabase · Tenant ID" },
          { title: "Pagos & Colas", sub: "Stripe Webhooks · Email/WhatsApp" }
        ]
      : [
          { title: "Client / Browser", sub: "Public Links & Authenticated Portal" },
          { title: "App & API Layer", sub: "Next.js · Auth Guard · Validation" },
          { title: "Database + RLS", sub: "PostgreSQL / Supabase · Tenant Isolation" },
          { title: "Billing & Queues", sub: "Stripe Webhooks · Async Reminders" }
        ];

  const boundaryNote = flow?.securityBoundary || (lang === "es"
    ? "Frontera de seguridad: validación de sesión en API + aislamiento obligatorio por Row Level Security (RLS) en base de datos"
    : "Security boundary: session verification at API layer + mandatory Row Level Security (RLS) isolation inside PostgreSQL");

  const boxW = 190;
  const gap = 32;
  const totalW = nodes.length * boxW + (nodes.length - 1) * gap + 40;
  const colors = [
    { bg: "#f8fafc", stroke: "#64748b", title: "#0f172a" },
    { bg: "#e0f2fe", stroke: "#0284c7", title: "#0369a1" },
    { bg: "#dcfce7", stroke: "#15803d", title: "#166534" },
    { bg: "#fef3c7", stroke: "#d97706", title: "#92400e" }
  ];

  const boxes = nodes.map((n, i) => {
    const x = 20 + i * (boxW + gap);
    const c = colors[i % colors.length];
    const arrow = i < nodes.length - 1
      ? `<line x1="${x + boxW}" y1="62" x2="${x + boxW + gap - 6}" y2="62" stroke="#475569" stroke-width="2" />
         <polygon points="${x + boxW + gap - 6},57 ${x + boxW + gap},62 ${x + boxW + gap - 6},67" fill="#475569" />`
      : "";
    return `
      <rect x="${x}" y="22" width="${boxW}" height="80" rx="10" fill="${c.bg}" stroke="${c.stroke}" stroke-width="1.6" />
      <text x="${x + boxW / 2}" y="52" text-anchor="middle" font-size="12.5" font-weight="700" fill="${c.title}">${esc(n.title)}</text>
      <text x="${x + boxW / 2}" y="74" text-anchor="middle" font-size="10" fill="#475569">${esc(n.sub)}</text>
      ${arrow}
    `;
  }).join("");

  return `
  <div class="arch-box">
    <svg viewBox="0 0 ${totalW} 146" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="System Architecture Diagram">
      <rect x="6" y="6" width="${totalW - 12}" height="134" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1" />
      ${boxes}
      <text x="${totalW / 2}" y="126" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0369a1">${esc(boundaryNote)}</text>
    </svg>
  </div>`;
}

function baseStyles() {
  return `
  :root {
    --ink: #0f172a;
    --muted: #475569;
    --line: #e2e8f0;
    --bg: #f8fafc;
    --card: #ffffff;
    --accent: #0284c7;
    --go: #15803d;
    --go-bg: #dcfce7;
    --cond: #b45309;
    --cond-bg: #fef3c7;
    --nogo: #b91c1c;
    --nogo-bg: #fee2e2;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 32px 20px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    color: var(--ink); background: var(--bg); line-height: 1.5;
  }
  .page {
    max-width: 960px; margin: 0 auto; background: var(--card);
    border: 1px solid var(--line); border-radius: 14px;
    padding: 36px 40px; box-shadow: 0 8px 30px rgba(15, 23, 42, 0.06);
  }
  .header {
    display: flex; justify-content: space-between; align-items: center;
    border-bottom: 2px solid var(--ink); padding-bottom: 18px; margin-bottom: 20px; gap: 16px;
  }
  .brand { display: flex; align-items: center; gap: 14px; }
  .brand-logo { width: 46px; height: 46px; object-fit: contain; border-radius: 8px; }
  .brand-name { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; }
  .brand-sub { font-size: 12.5px; color: var(--muted); }
  .meta { text-align: right; font-size: 12.5px; color: var(--muted); }
  .meta strong { color: var(--ink); }
  .pill {
    display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: 0.04em;
    padding: 5px 10px; border-radius: 999px; background: #e0f2fe; color: #0369a1;
    margin-bottom: 16px; text-transform: uppercase;
  }
  .verdict-box {
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    padding: 16px 20px; border-radius: 12px; margin-bottom: 20px; border: 1px solid var(--line);
    break-inside: avoid; page-break-inside: avoid;
  }
  .verdict-GO { background: var(--go-bg); border-color: #86efac; color: var(--go); }
  .verdict-CONDITIONAL { background: var(--cond-bg); border-color: #fcd34d; color: var(--cond); }
  .verdict-NO-GO { background: var(--nogo-bg); border-color: #fca5a5; color: var(--nogo); }
  .verdict-tag { font-size: 24px; font-weight: 800; letter-spacing: 0.02em; white-space: nowrap; flex-shrink: 0; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; break-inside: avoid; }
  .stat {
    border: 1px solid var(--line); border-radius: 10px; padding: 12px 14px; background: #fcfdff;
  }
  .stat-val { font-size: 24px; font-weight: 800; color: var(--ink); }
  .stat-lbl { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .section-block { margin-top: 22px; }
  h2 {
    font-size: 16px; margin: 22px 0 10px; padding-bottom: 5px;
    border-bottom: 1px solid var(--line); color: var(--ink);
    break-after: avoid; page-break-after: avoid;
  }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-bottom: 14px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { background: #f1f5f9; font-weight: 700; color: var(--ink); }
  .sev {
    display: inline-block; font-size: 10.5px; font-weight: 800; padding: 3px 7px;
    border-radius: 6px; text-transform: uppercase; white-space: nowrap;
  }
  .sev-CRITICAL { background: var(--nogo-bg); color: var(--nogo); }
  .sev-HIGH { background: var(--cond-bg); color: var(--cond); }
  .sev-MEDIUM { background: #e0f2fe; color: #0369a1; }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px; background: #f1f5f9; padding: 1px 4px; border-radius: 4px;
  }
  .code-label { font-size: 10.5px; font-weight: 700; color: var(--muted); margin-top: 6px; margin-bottom: 2px; }
  .code-snip, .code-fix {
    margin: 2px 0 0; padding: 6px 8px; border-radius: 6px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 10.5px; white-space: pre-wrap; word-break: break-word; line-height: 1.4;
  }
  .code-snip { background: #fef2f2; border: 1px solid #fecaca; color: #7f1d1d; }
  .code-fix { background: #f0fdf4; border: 1px solid #bbf7d0; color: #14532d; }
  .arch-box { margin: 8px 0 18px; break-inside: avoid; page-break-inside: avoid; }
  .health-list { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 12px; }
  .chip { font-size: 11.5px; padding: 4px 9px; border-radius: 8px; border: 1px solid var(--line); }
  .chip-ok { background: #f0fdf4; border-color: #bbf7d0; color: #166534; }
  .chip-no { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
  .dep-bar {
    font-size: 12px; padding: 9px 12px; border-radius: 8px;
    background: #f8fafc; border: 1px solid var(--line); color: var(--muted); margin-bottom: 16px;
  }
  .unverified-box {
    background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px;
    padding: 12px 16px; font-size: 12.5px; color: #78350f; margin-top: 18px;
    break-inside: avoid; page-break-inside: avoid;
  }
  .unverified-box ul { margin: 6px 0 0; padding-left: 18px; }
  .decisions-block { break-inside: avoid; page-break-inside: avoid; }
  .decisions-block ol { margin: 8px 0 0; padding-left: 20px; font-size: 13px; }
  .decisions-block li { margin-bottom: 6px; }
  .notice {
    background: #f8fafc; border-left: 4px solid var(--accent); padding: 12px 15px;
    font-size: 12.5px; color: var(--muted); border-radius: 0 8px 8px 0; margin-top: 20px;
    break-inside: avoid; page-break-inside: avoid;
  }
  .footer {
    margin-top: 26px; padding-top: 14px; border-top: 1px solid var(--line);
    font-size: 11.5px; color: var(--muted); text-align: center;
  }
  @media print {
    body { background: #fff; padding: 0; }
    .page { border: none; box-shadow: none; padding: 14px 18px; max-width: 100%; }
  }
  `;
}

export function renderTriageReport(data, opts) {
  const lang = opts.lang === "es" ? "es" : "en";
  const t = I18N[lang];
  const client = opts.client || data.clientName || "Client";
  const project = opts.project || data.projectName || "Application Repository";
  const dateStr = (data.scannedAt || new Date().toISOString()).slice(0, 10);
  const verdict = data.verdict || "CONDITIONAL";
  const logoHtml = loadLogoHtml(opts.logo);

  const healthEntries = [
    ["package.json", data.repoHealth?.hasPackageJson],
    ["Lockfile", data.repoHealth?.hasLockfile],
    ["TypeScript", data.repoHealth?.hasTypeScript],
    [".env.example", data.repoHealth?.hasEnvExample],
    ["README.md", data.repoHealth?.hasReadme],
    ["CI Workflow", data.repoHealth?.hasCiWorkflow],
    ["Test Script", data.repoHealth?.hasTestScript],
    ["Build Script", data.repoHealth?.hasBuildScript],
    ["Lint Script", data.repoHealth?.hasLintScript]
  ];

  const dep = data.dependencyAudit || { status: "SKIPPED_NO_LOCKFILE", critical: 0, high: 0, moderate: 0, low: 0 };
  const depStatusText = dep.status === "COMPLETED"
    ? `${t.depAuditStatus.COMPLETED} (Critical: ${dep.critical} · High: ${dep.high} · Moderate: ${dep.moderate})`
    : (t.depAuditStatus[dep.status] || dep.status);

  const localizedFindings = (data.findings || []).map((f) => localizeFinding(f, lang));

  const findingsRows = localizedFindings.map((f) => `
    <tr>
      <td><span class="sev sev-${esc(f.severity)}">${esc(f.sevLabel)}</span></td>
      <td>
        <strong>${esc(f.title)}</strong><br/>
        <code>${esc(f.file)}:${esc(f.line)}</code>
        ${f.snippet ? `<div class="code-label">${esc(t.detectedCodeLabel)}</div><pre class="code-snip">${esc(f.snippet)}</pre>` : ""}
      </td>
      <td>${esc(f.businessImpact)}</td>
      <td>
        <div>${esc(f.developerAction)}</div>
        ${f.fixExample ? `<div class="code-label">${esc(t.fixPatchLabel)}</div><pre class="code-fix">${esc(f.fixExample)}</pre>` : ""}
      </td>
    </tr>`).join("");

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>DevelopOss — ${esc(project)} (${esc(verdict)})</title>
<style>${baseStyles()}</style>
</head>
<body>
<div class="page">
  <div class="header">
    <div class="brand">
      ${logoHtml}
      <div>
        <div class="brand-name">DevelopOss</div>
        <div class="brand-sub">${esc(t.triageSubtitle)}</div>
      </div>
    </div>
    <div class="meta">
      <div>${esc(t.preparedFor)}: <strong>${esc(client)}</strong></div>
      <div>${esc(t.project)}: <strong>${esc(project)}</strong></div>
      <div>${esc(t.date)}: <strong>${esc(dateStr)}</strong></div>
    </div>
  </div>

  <div class="pill">${esc(t.readOnlyBadge)}</div>

  <div class="verdict-box verdict-${esc(verdict)}">
    <div>
      <div style="font-size:12px;font-weight:700;text-transform:uppercase">${esc(t.verdictLabel)}</div>
      <div style="font-size:13.5px;margin-top:4px">${esc(t.verdictDesc[verdict] || "")}</div>
    </div>
    <div class="verdict-tag">${esc(verdict)}</div>
  </div>

  <div class="grid-4">
    <div class="stat"><div class="stat-val" style="color:#b91c1c">${data.counts?.CRITICAL ?? 0}</div><div class="stat-lbl">${esc(t.metricsCritical)}</div></div>
    <div class="stat"><div class="stat-val" style="color:#b45309">${data.counts?.HIGH ?? 0}</div><div class="stat-lbl">${esc(t.metricsHigh)}</div></div>
    <div class="stat"><div class="stat-val" style="color:#0369a1">${data.counts?.MEDIUM ?? 0}</div><div class="stat-lbl">${esc(t.metricsMedium)}</div></div>
    <div class="stat"><div class="stat-val">${data.repoHealth?.filesScanned ?? 0}</div><div class="stat-lbl">${esc(t.metricsFiles)}</div></div>
  </div>

  <h2>${esc(t.repoHealth)}</h2>
  <div class="health-list">
    ${healthEntries.map(([lbl, ok]) => `<span class="chip ${ok ? "chip-ok" : "chip-no"}">${ok ? t.chipOk : t.chipMissing} · ${esc(lbl)}</span>`).join("")}
  </div>
  <div class="dep-bar"><strong>${esc(t.depAuditLabel)}:</strong> ${esc(depStatusText)}</div>

  <h2>${esc(t.findingsTitle)}</h2>
  ${localizedFindings.length === 0
    ? `<p style="color:#15803d;font-weight:600">${esc(t.noFindings)}</p>`
    : `<table>
        <thead>
          <tr>
            <th style="width:92px">${esc(t.colSeverity)}</th>
            <th style="width:33%">${esc(t.colLocation)}</th>
            <th style="width:23%">${esc(t.colImpact)}</th>
            <th>${esc(t.colAction)}</th>
          </tr>
        </thead>
        <tbody>${findingsRows}</tbody>
      </table>`}

  <div class="unverified-box">
    <strong>${esc(t.unverifiedTitle)}:</strong>
    <ul>${t.unverifiedList.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>
  </div>

  <div class="notice">
    <strong>${esc(t.scopeTitle)}:</strong> ${esc(t.scopeTextTriage)}
  </div>
  <div class="footer">${esc(t.footer)}</div>
</div>
</body>
</html>`;

  const mdLines = [
    `# DevelopOss — ${t.triageSubtitle}`,
    `- **${t.preparedFor}:** ${client}`,
    `- **${t.project}:** ${project}`,
    `- **${t.date}:** ${dateStr}`,
    `- **${t.verdictLabel}:** \`${verdict}\``,
    `- **Counts:** CRITICAL=${data.counts?.CRITICAL ?? 0} | HIGH=${data.counts?.HIGH ?? 0} | MEDIUM=${data.counts?.MEDIUM ?? 0}`,
    `- **${t.depAuditLabel}:** ${depStatusText}`,
    ``,
    `## ${t.findingsTitle}`,
    ...localizedFindings.length === 0
      ? [t.noFindings]
      : localizedFindings.map((f, idx) =>
          `${idx + 1}. **[${f.sevLabel}] ${f.title}** (\`${f.file}:${f.line}\`)\n   - *${t.colImpact}:* ${f.businessImpact}\n   - *${t.colAction}:* ${f.developerAction}${f.fixExample ? `\n   \`\`\`\n   ${f.fixExample.replace(/\n/g, "\n   ")}\n   \`\`\`` : ""}`
        ),
    ``,
    `## ${t.unverifiedTitle}`,
    ...t.unverifiedList.map((u) => `- ${u}`),
    ``,
    `> **${t.scopeTitle}:** ${t.scopeTextTriage}`
  ];

  return { html, markdown: mdLines.join("\n") + "\n" };
}

export function renderBlueprintReport(data, opts) {
  const lang = opts.lang === "es" ? "es" : "en";
  const t = I18N[lang];
  const client = opts.client || data.clientName || "Client";
  const project = opts.project || data.projectName || "New Product Blueprint";
  const dateStr = (data.date || new Date().toISOString()).slice(0, 10);
  const verdict = data.verdict || "GO";
  const logoHtml = loadLogoHtml(opts.logo);

  const stackRows = (data.stack || []).map((s) => `
    <tr>
      <td><strong>${esc(s.layer)}</strong></td>
      <td>${esc(s.choice)}</td>
      <td>${esc(s.rationale)}</td>
    </tr>`).join("");

  const dataModelRows = (data.dataModel || []).map((d) => `
    <tr>
      <td><code>${esc(d.table)}</code></td>
      <td>${esc(d.columns)}</td>
      <td>${esc(d.rlsRule)}</td>
    </tr>`).join("");

  const permRows = (data.permissions || []).map((p) => `
    <tr>
      <td><strong>${esc(p.role)}</strong></td>
      <td>${esc(p.read)}</td>
      <td>${esc(p.write)}</td>
      <td>${esc(p.admin)}</td>
    </tr>`).join("");

  const apiRows = (data.apiContracts || []).map((a) => `
    <tr>
      <td><code>${esc(a.endpoint)}</code></td>
      <td>${esc(a.auth)}</td>
      <td>${esc(a.contract)}</td>
    </tr>`).join("");

  const milestoneRows = (data.milestones || []).map((m) => `
    <tr>
      <td><strong>${esc(m.phase)}</strong></td>
      <td>${esc(m.scope)}</td>
      <td style="white-space:nowrap">${esc(m.estimate)}</td>
      <td>${esc(m.doneCriteria)}</td>
    </tr>`).join("");

  const riskRows = (data.risks || []).map((r) => `
    <tr>
      <td><span class="sev sev-${esc(r.severity || "HIGH")}">${esc(lang === "es" ? (SEV_ES_LABEL[r.severity || "HIGH"] || r.severity || "ALTO") : (r.severity || "HIGH"))}</span></td>
      <td><strong>${esc(r.risk)}</strong></td>
      <td>${esc(r.mitigation)}</td>
    </tr>`).join("");

  const costRows = (data.costEstimate || []).map((c) => `
    <tr>
      <td><strong>${esc(c.tier)}</strong></td>
      <td style="white-space:nowrap">${esc(c.monthlyUsd)}</td>
      <td>${esc(c.notes)}</td>
    </tr>`).join("");

  const decisionsHtml = (data.decisions || []).map((d) => `<li><strong>${esc(d.question)}</strong> — <em>${esc(d.recommended)}</em></li>`).join("");

  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>DevelopOss Blueprint — ${esc(project)}</title>
<style>${baseStyles()}</style>
</head>
<body>
<div class="page">
  <div class="header">
    <div class="brand">
      ${logoHtml}
      <div>
        <div class="brand-name">DevelopOss</div>
        <div class="brand-sub">${esc(t.blueprintSubtitle)}</div>
      </div>
    </div>
    <div class="meta">
      <div>${esc(t.preparedFor)}: <strong>${esc(client)}</strong></div>
      <div>${esc(t.project)}: <strong>${esc(project)}</strong></div>
      <div>${esc(t.date)}: <strong>${esc(dateStr)}</strong></div>
    </div>
  </div>

  <div class="pill">${esc(t.blueprintBadge)}</div>

  <h2>${esc(t.execSummary)}</h2>
  <p style="font-size:13.5px;margin-top:4px">${esc(data.summary || "")}</p>

  <h2>${esc(t.archDiagramTitle)}</h2>
  ${renderArchitectureSvg(data.architectureFlow, lang)}

  <h2>${esc(t.stackTitle)}</h2>
  <table>
    <thead><tr><th style="width:18%">${esc(t.bpCols.layer)}</th><th style="width:32%">${esc(t.bpCols.choice)}</th><th>${esc(t.bpCols.rationale)}</th></tr></thead>
    <tbody>${stackRows}</tbody>
  </table>

  ${dataModelRows ? `
  <h2>${esc(t.dataModelTitle)}</h2>
  <table>
    <thead><tr><th style="width:18%">${esc(t.bpCols.table)}</th><th style="width:40%">${esc(t.bpCols.columns)}</th><th>${esc(t.bpCols.ownership)}</th></tr></thead>
    <tbody>${dataModelRows}</tbody>
  </table>` : ""}

  ${permRows ? `
  <h2>${esc(t.permissionsTitle)}</h2>
  <table>
    <thead><tr><th style="width:18%">${esc(t.bpCols.role)}</th><th>${esc(t.bpCols.read)}</th><th>${esc(t.bpCols.write)}</th><th>${esc(t.bpCols.admin)}</th></tr></thead>
    <tbody>${permRows}</tbody>
  </table>` : ""}

  ${apiRows ? `
  <h2>${esc(t.apiContractsTitle)}</h2>
  <table>
    <thead><tr><th style="width:28%">${esc(t.bpCols.endpoint)}</th><th style="width:24%">${esc(t.bpCols.auth)}</th><th>${esc(t.bpCols.contract)}</th></tr></thead>
    <tbody>${apiRows}</tbody>
  </table>` : ""}

  <h2>${esc(t.milestonesTitle)}</h2>
  <table>
    <thead><tr><th style="width:20%">${esc(t.bpCols.phase)}</th><th>${esc(t.bpCols.deliverables)}</th><th style="width:12%">${esc(t.bpCols.effort)}</th><th>${esc(t.bpCols.done)}</th></tr></thead>
    <tbody>${milestoneRows}</tbody>
  </table>

  <h2>${esc(t.costTitle)}</h2>
  <table>
    <thead><tr><th style="width:34%">${esc(t.bpCols.tier)}</th><th style="width:20%">${esc(t.bpCols.cost)}</th><th>${esc(t.bpCols.assumptions)}</th></tr></thead>
    <tbody>${costRows}</tbody>
  </table>

  <h2>${esc(t.risksTitle)}</h2>
  <table>
    <thead><tr><th style="width:92px">${esc(t.colSeverity)}</th><th style="width:38%">${esc(t.bpCols.risk)}</th><th>${esc(t.bpCols.mitigation)}</th></tr></thead>
    <tbody>${riskRows}</tbody>
  </table>

  ${decisionsHtml ? `<div class="decisions-block"><h2>${esc(t.decisionsTitle)}</h2><ol>${decisionsHtml}</ol></div>` : ""}

  <div class="notice">
    <strong>${esc(t.scopeTitle)}:</strong> ${esc(t.scopeTextBlueprint)}
  </div>
  <div class="footer">${esc(t.footer)}</div>
</div>
</body>
</html>`;

  const mdLines = [
    `# DevelopOss — ${t.blueprintSubtitle}`,
    `- **${t.preparedFor}:** ${client}`,
    `- **${t.project}:** ${project}`,
    `- **${t.date}:** ${dateStr}`,
    `- **Status:** \`${verdict}\``,
    ``,
    `## ${t.execSummary}`,
    data.summary || "",
    ``,
    `## ${t.stackTitle}`,
    ...(data.stack || []).map((s) => `- **${s.layer}:** ${s.choice} — ${s.rationale}`),
    ...(data.dataModel?.length ? ["", `## ${t.dataModelTitle}`, ...data.dataModel.map((d) => `- \`${d.table}\` (${d.columns}) — *RLS:* ${d.rlsRule}`)] : []),
    ...(data.apiContracts?.length ? ["", `## ${t.apiContractsTitle}`, ...data.apiContracts.map((a) => `- \`${a.endpoint}\` [${a.auth}] — ${a.contract}`)] : []),
    ``,
    `## ${t.milestonesTitle}`,
    ...(data.milestones || []).map((m) => `- **${m.phase} (${m.estimate}):** ${m.scope} | *Done:* ${m.doneCriteria}`),
    ``,
    `## ${t.risksTitle}`,
    ...(data.risks || []).map((r) => `- **[${r.severity || "HIGH"}] ${r.risk}** — ${r.mitigation}`),
    ``,
    `> **${t.scopeTitle}:** ${t.scopeTextBlueprint}`
  ];

  return { html, markdown: mdLines.join("\n") + "\n" };
}

if (process.argv[1] && process.argv[1].endsWith("generate_client_report.mjs")) {
  const args = parseArgs(process.argv.slice(2));
  const mode = args.mode || "triage";
  const inputPath = args.input;
  const outDir = resolve(args["out-dir"] || "./report-output");
  const lang = args.lang || "en";

  if (!inputPath || !existsSync(inputPath)) {
    console.error("Usage: node generate_client_report.mjs --mode=triage|blueprint --input=<file.json> --out-dir=<dir> [--lang=en|es] [--logo=<path>]");
    process.exit(2);
  }

  const data = JSON.parse(readFileSync(inputPath, "utf8"));
  const rendered = mode === "blueprint"
    ? renderBlueprintReport(data, { lang, client: args.client, project: args.project, logo: args.logo })
    : renderTriageReport(data, { lang, client: args.client, project: args.project, logo: args.logo });

  mkdirSync(outDir, { recursive: true });
  const slug = `${mode}-report-${lang}`;
  const htmlPath = join(outDir, `${slug}.html`);
  const mdPath = join(outDir, `${slug}.md`);

  writeFileSync(htmlPath, rendered.html, "utf8");
  writeFileSync(mdPath, rendered.markdown, "utf8");

  console.log(`Generated HTML report: ${htmlPath}`);
  console.log(`Generated Markdown report: ${mdPath}`);
}
