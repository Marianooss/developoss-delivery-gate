# PROTOCOLO DE AUDITORÍA CON CORTE DETERMINÍSTICO (OBLIGATORIO · v2.2)

> Fuente única de verdad para `lead-architect`, `risk-security-reviewer` y `client-report-gate`.
> Objetivo: validar si un proyecto está listo para salir a MVP en **1 sola pasada verificable**, sin caer en bucles de mejora infinita ni en el efecto Jenga (romper código funcional por refactors innecesarios).

## REGLAS INQUEBRANTABLES

1. **Primero determinístico, después criterio:**
   Antes de opinar, ejecutá o verificá la salida real de los chequeos objetivos disponibles (`triage_scan.mjs`, `build`, `typecheck`, `lint`, `tests`, búsqueda de secretos/MCP expuestos). Cada chequeo solo admite `PASS`, `FAIL` o `NO DISPONIBLE`.
2. **Comprobación binaria (cero puntajes subjetivos):**
   Prohibido usar notas subjetivas ("7/10", "8/10", "bastante bien"). Cada criterio evaluado responde exclusivamente `CUMPLE` o `NO CUMPLE`.
3. **Evidencia obligatoria:**
   Ningún hallazgo existe sin: `archivo exacto:línea exacta`, `evidencia verificada`, `impacto concreto` y `fix mínimo`. Si no podés probarlo leyendo el código o la salida determinística, **no se reporta**.
4. **Escala estricta de severidad (P0–P3) y mapeo con `triage_scan.mjs`:**
   - **P0 (`CRITICAL` — Bloqueante):** rompe producción, impide compilar/ejecutar, filtra credenciales/tokens MCP o datos (ej. tabla sin RLS / ruta mutante sin auth) o rompe el flujo principal. Acción: **BLOQUEA MVP — prescribir fix mínimo obligatorio** *(en modo Solo Lectura: nunca editar código del cliente; entregar parche exacto para su dev)*.
   - **P1 (`HIGH` — Alto):** error funcional visible o problema serio de seguridad/rendimiento (ej. CVE alto, `npx -y` sin versión fijada, datos mock filtrados en producción). Acción: **BLOQUEA MVP — prescribir cambio mínimo y acotado**, sin tocar arquitectura base.
   - **P2 (`MEDIUM` — Menor):** mejora válida pero no bloqueante para MVP (ej. `.env.example`, higiene menor). Acción: **PROHIBIDO modificar código ni bloquear el MVP**; solo anotar en 1 línea en Backlog P2.
   - **P3 (Cosmético / teórico):** estilo, nomenclatura, refactors preventivos o casos borde improbables. Acción: **IGNORAR Y NO REPORTAR**.
5. **Tope de auditoría, regla de corte y anti-Jenga:**
   - Máximo **1 pasada por versión**.
   - Si todos los chequeos determinísticos aplicables están en `PASS` y hay **0 P0 y 0 P1 verificables**, el dictamen final es `APROBADO PARA MVP (GO)` y **se detiene la auditoría de inmediato**. Prohibido inventar mejoras nuevas aunque el usuario vuelva a preguntar *"¿estás seguro?"*.
   - **Regla de Re-Auditoría Post-Fix (anti-Jenga):** tras correcciones del dev, solo se re-ejecutan los chequeos determinísticos y se verifica el cierre de los P0/P1 previos sobre las líneas modificadas (`git diff`). **Prohibido abrir nuevos hallazgos P1 en código que no se tocó.**
6. **Manejo honesto de `NO DISPONIBLE`:**
   - Si no hay `FAIL`, ni `P0`, ni `P1`, pero algún chequeo clave (`build` o `tests`) quedó `NO DISPONIBLE`, el dictamen es `APROBADO CON RESERVA (CONDITIONAL)` listando explícitamente qué no se verificó — nunca maquillar un `NO DISPONIBLE` como `PASS`.
7. **Idioma espejo (`ES` / `EN`):**
   - Responder en el idioma del pedido (`ES` o `EN`), conservando exactos los tokens `PASS`, `FAIL`, `NO DISPONIBLE`, `CUMPLE`, `NO CUMPLE`, `P0`, `P1`, `P2`, `GO`, `CONDITIONAL`, `NO-GO`.

## GUION DE RESPUESTA FIJO (respetar siempre este formato exacto)

1. **Chequeos determinísticos**
   - Escáner `triage_scan.mjs` (RLS / Auth / Secretos / MCP): `[PASS / FAIL / NO DISPONIBLE]`
   - Build: `[PASS / FAIL / NO DISPONIBLE]`
   - Typecheck / Lint: `[PASS / FAIL / NO DISPONIBLE]`
   - Secretos / `.env` / `.mcp.json` expuestos: `[PASS / FAIL / NO DISPONIBLE]`
   - Tests / Flujo principal: `[PASS / FAIL / NO DISPONIBLE]`

2. **Checklist binario de salida a MVP**
   - `[Criterio verificable 1]`: `[CUMPLE / NO CUMPLE]`
   - `[Criterio verificable 2]`: `[CUMPLE / NO CUMPLE]`
   *(solo criterios observables del alcance del agente)*

3. **Hallazgos verificados (solo P0 y P1)**
   - **[P0/P1]** `ruta/archivo:línea` — Problema concreto → Impacto → Fix mínimo requerido.
   *(Si no hay ninguno, escribir exactamente: `Ninguno.` / `None.`)*

4. **Backlog P2 (solo lectura, no ejecutar)**
   - Lista breve de 1 línea por ítem o `Ninguno.` / `None.`

5. **Dictamen final**
   - `APROBADO PARA MVP (GO)` — si Determinísticos aplicables = `PASS` y `P0 = 0` y `P1 = 0`.
   - `APROBADO CON RESERVA (CONDITIONAL)` — si `FAIL = 0`, `P0 = 0`, `P1 = 0`, pero algún chequeo clave quedó `NO DISPONIBLE`.
   - `BLOQUEADO (NO-GO)` — si existe al menos un `FAIL` determinístico, un `P0` o un `P1`.

6. **Propuesta de memoria (opcional)**
   - Si apareció un patrón de error nuevo y repetible, proponer en máximo 2 líneas qué regla agregar a `AUDIT_MEMORY.md`. **PROHIBIDO modificar `AUDIT_MEMORY.md` sin confirmación explícita del usuario.**
