-- RF-22 (M-03), Paso 3 tanda (c): deshacer importaciones del catálogo de
-- vulnerabilidades.
--
-- Decisiones de Angel (2026-12-07):
--   * La importación sigue SUMANDO al catálogo (upsert por CVE): no se cambia.
--   * No se guarda una foto del catálogo: por importación se guarda solo lo
--     que cambió — los CVE que agregó y los valores ANTERIORES de los que
--     actualizó.
--   * Restaurar = deshacer las importaciones posteriores en orden, de la más
--     nueva a la más vieja.
--   * El estado y la fecha de remediación actuales se conservan siempre: no
--     se guardan acá ni se restauran (son del analista, no del archivo; ver
--     el arreglo de la tanda a).
--   * Se pueden deshacer las 3 últimas importaciones; antes de descartar la
--     más vieja, la pantalla avisa.

-- id numérico creciente: ordena las importaciones de un analista sin
-- depender de que dos tengan la misma fecha, y ocupa 8 bytes en cada fila de
-- cambios (un UUID en texto ocuparía 37).
CREATE TABLE IF NOT EXISTS importaciones_catalogo (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  analista_id TEXT NOT NULL REFERENCES analistas(id) ON DELETE CASCADE,
  -- Nombre del archivo, host+ruta del link (sin la query string, como en la
  -- auditoría) o la API de NVD.
  origen TEXT NOT NULL,
  fecha TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_importaciones_catalogo_analista ON importaciones_catalogo (analista_id, id DESC);

-- Una fila por CVE que la importación agregó o cuyos datos cambió. Un CVE
-- que venía en el archivo con los mismos datos que ya tenía no ocupa nada.
--   agregada = true:  no existía; deshacer lo quita. Sin valores anteriores.
--   agregada = false: existía; deshacer le devuelve estos valores.
-- Si el mismo CVE aparece dos veces en una importación, queda la primera
-- fila (ON CONFLICT DO NOTHING al registrar): es el estado de ANTES de la
-- importación, que es al que hay que volver.
CREATE TABLE IF NOT EXISTS cambios_de_importacion (
  importacion_id BIGINT NOT NULL REFERENCES importaciones_catalogo(id) ON DELETE CASCADE,
  cve VARCHAR(20) NOT NULL,
  agregada BOOLEAN NOT NULL,
  software VARCHAR(255),
  cvss_score NUMERIC(3,1),
  tipo_vulnerabilidad VARCHAR(100),
  acceso_remoto BOOLEAN,
  dias_para_parche INTEGER,
  PRIMARY KEY (importacion_id, cve),
  CONSTRAINT chk_cambios_de_importacion_valores_anteriores CHECK (
    agregada
    OR (software IS NOT NULL AND cvss_score IS NOT NULL AND tipo_vulnerabilidad IS NOT NULL AND acceso_remoto IS NOT NULL)
  )
);
