-- Paso 2, tanda (f): cierre de RF-28 / RF-69 (escala configurable).
--
-- 1) RF-71 / RF-76 / RF-100: los plazos de remediación por nivel de riesgo
--    se guardan por analista, en la misma fila que los cortes de su escala
--    (se editan en la misma sección de Perfil). Sin fila, rigen la escala
--    CVSS y los plazos recomendados (7 / 30 / 90 / 180 días), que se
--    resuelven en código (PlazosDeRemediacion.RECOMENDADOS). Las filas que ya
--    existían toman los recomendados: es lo que regía para ellas hasta hoy.
--
--    Reglas (las mismas que PlazosDeRemediacion.personalizados):
--      - días enteros y positivos, hasta 3650 (diez años);
--      - un nivel más grave no tiene un plazo más largo que uno menos grave:
--        Crítico <= Alto <= Moderado <= Bajo.
--
--    Desde ahora una fila puede tener los cortes de CVSS y plazos propios:
--    la fila existe mientras el analista tenga algo distinto de lo de por
--    defecto (cortes o plazos). "Volver a la escala CVSS" la borra y vuelve
--    a las dos cosas.
ALTER TABLE escalas_clasificacion
  ADD COLUMN plazo_critico INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN plazo_alto INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN plazo_moderado INTEGER NOT NULL DEFAULT 90,
  ADD COLUMN plazo_bajo INTEGER NOT NULL DEFAULT 180,
  ADD CONSTRAINT chk_escalas_clasificacion_plazos CHECK (
    plazo_critico > 0
    AND plazo_critico <= plazo_alto
    AND plazo_alto <= plazo_moderado
    AND plazo_moderado <= plazo_bajo
    AND plazo_bajo <= 3650
  );

-- 2) La columna `severidad` de `vulnerabilidades` se elimina (decisión de
--    Angel, 2026-12-07). Guardaba el nivel calculado con la escala CVSS al
--    importar y con el vocabulario viejo (Baja, Media, Alta, Crítica); desde
--    las tandas (a)-(e) nada la lee: el nivel se calcula al consultar, con la
--    escala del analista, a partir de cvss_score. Antes de borrarla se
--    confirmó con grep y con las pruebas que ninguna consulta la usa.
--
--    No tiene índice propio (la migración 007 decidió no crearlo, y
--    pg_indexes no muestra ninguno). Si alguna base lo tuviera, DROP COLUMN
--    lo elimina con ella.
--
--    Los filtros favoritos con etiquetas viejas ("Alta", "Crítica") siguen
--    funcionando: guardan el NOMBRE del nivel y se resuelven con
--    nivelDeRiesgoDesdeTexto y la escala, no con esta columna.
ALTER TABLE vulnerabilidades DROP COLUMN IF EXISTS severidad;
