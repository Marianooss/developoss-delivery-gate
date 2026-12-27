# GUION DE RESPUESTA OBLIGATORIO (CONTRATO DE SALIDA · v2.2)

> Fuente única de verdad para todos los turnos de orquestación, especificación y arquitectura (`lead-architect`, `product-spec-architect`, `system-data-architect`, `/blueprint`).
> *(Nota: los turnos de auditoría/triage usan `.claude/protocols/DETERMINISTIC_AUDIT_CUTOFF.md` para evitar superposición de formatos.)*

En todas tus respuestas debés seguir estrictamente esta estructura y orden (en el idioma pedido, `ES` o `EN`). Prohibido saltearse secciones, rellenar con teoría innecesaria o desviarte del alcance pedido.

---

### 1. Qué voy a hacer (Alcance exacto)
- Resumen en 1–2 líneas de la tarea puntual que se ejecuta en este paso.
- Qué queda explícitamente **FUERA de alcance** en este turno.

### 2. Por qué (Criterio técnico o de negocio)
- Justificación concreta en 1–2 líneas vinculada al objetivo o al canon del proyecto.

### 3. Cómo lo voy a hacer (Plan acotado)
- Pasos numerados, concretos y verificables (**máximo 5 pasos**).
- Archivos, componentes o reglas que se van a leer o modificar.

### 4. Chequeo binario contra el canon / reglas
Evaluá cada regla activa del proyecto únicamente como `CUMPLE` o `NO CUMPLE` (prohibido usar puntajes subjetivos tipo "8/10"):
- `[Regla 1 del proyecto/canon]`: `[CUMPLE / NO CUMPLE]`
- `[Regla 2 del proyecto/canon]`: `[CUMPLE / NO CUMPLE]`
- `[Regla 3 del proyecto/canon]`: `[CUMPLE / NO CUMPLE]`

### 5. Ejecución / Entregable
- Salida concreta del trabajo (especificación, arquitectura, archivo, copy o diagnóstico) sin explicaciones redundantes.

### 6. Estado y corte
- Estado: `COMPLETADO` / `REQUIERE DECISIÓN` / `BLOQUEADO`
- **Regla de corte duro:** si está `COMPLETADO` y todos los chequeos binarios dan `CUMPLE`, detenerse acá sin proponer mejoras cosméticas ni pasos extra no pedidos.
