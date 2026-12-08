-- RF-22 (M-03), Paso 3 tanda (b): "el sistema conserva las últimas versiones
-- cargadas de un mismo dataset; el analista puede consultarlas o restaurar
-- una anterior".
--
-- Una SERIE agrupa las cargas sucesivas de un mismo dataset (el archivo de
-- abril, el de mayo…). Cada carga sigue siendo lo que ya era: un dataset
-- original (version 0) con su propio árbol de versiones de limpieza
-- (RF-136, migración 016). La serie queda un nivel por encima:
--   serie → cargas (originales) → versiones procesadas de cada carga
--
-- Decisiones de Angel (2026-12-07):
--   * Al cargar, el sistema SUGIERE una serie (mismo nombre de archivo o al
--     menos la mitad de las columnas en común) y el analista confirma. Nunca
--     se agrupa solo: mientras no confirme, la carga queda en una serie
--     propia.
--   * Una carga se puede mover de serie; queda en la auditoría.
--   * Restaurar = abrir una carga anterior y seguir trabajando. No hay
--     puntero de "carga vigente".
CREATE TABLE IF NOT EXISTS series_de_datasets (
  id TEXT PRIMARY KEY,
  analista_id TEXT NOT NULL REFERENCES analistas(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL CHECK (length(btrim(nombre)) > 0),
  fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Destino de la clave foránea compuesta de abajo: una carga solo puede
  -- estar en una serie del mismo analista, también si alguien escribe a mano.
  CONSTRAINT uq_series_de_datasets_id_analista UNIQUE (id, analista_id)
);

CREATE INDEX IF NOT EXISTS idx_series_de_datasets_analista ON series_de_datasets (analista_id);

ALTER TABLE datasets_genericos ADD COLUMN IF NOT EXISTS serie_id TEXT;

ALTER TABLE datasets_genericos DROP CONSTRAINT IF EXISTS fk_datasets_genericos_serie;
ALTER TABLE datasets_genericos
  ADD CONSTRAINT fk_datasets_genericos_serie
  FOREIGN KEY (serie_id, analista_id) REFERENCES series_de_datasets (id, analista_id);

-- Solo las cargas (originales) pertenecen a una serie; una versión procesada
-- pertenece a la serie de su original.
ALTER TABLE datasets_genericos DROP CONSTRAINT IF EXISTS chk_datasets_genericos_serie_solo_en_originales;
ALTER TABLE datasets_genericos
  ADD CONSTRAINT chk_datasets_genericos_serie_solo_en_originales CHECK (dataset_original_id IS NULL OR serie_id IS NULL);

CREATE INDEX IF NOT EXISTS idx_datasets_genericos_serie ON datasets_genericos (serie_id) WHERE serie_id IS NOT NULL;

-- Las cargas anteriores a esta migración: cada una en una serie propia, con
-- el nombre de su archivo. No se agrupan por su cuenta: el criterio podría
-- equivocarse y agrupar es decisión del analista. El id de la serie es el de
-- la carga con un prefijo, para que la migración se pueda correr dos veces.
INSERT INTO series_de_datasets (id, analista_id, nombre, fecha_creacion)
SELECT 'serie-' || d.id, d.analista_id, d.nombre_archivo, d.fecha_carga
  FROM datasets_genericos d
 WHERE d.dataset_original_id IS NULL AND d.serie_id IS NULL
ON CONFLICT (id) DO NOTHING;

UPDATE datasets_genericos d
   SET serie_id = 'serie-' || d.id
 WHERE d.dataset_original_id IS NULL AND d.serie_id IS NULL;

-- serie_id NO está en la lista de impedir_modificar_identidad_de_dataset
-- (migración 016): mover una carga de serie no cambia QUÉ dataset es.
--
-- Borrar una carga (decisión de Angel: solo a mano, confirmando con el nombre
-- del archivo) es un DELETE de la fila original: sus versiones procesadas,
-- sus registros y su bitácora se van en cascada (migraciones 011 y 016). La
-- auditoría (registros_auditoria.dataset_id, sin clave foránea) se conserva.
