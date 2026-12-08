-- RF-04 (pantalla de administración de usuarios): fecha de alta de cada
-- cuenta. Las cuentas que ya existían quedan en NULL: el alta no se auditaba
-- y no hay de dónde sacar la fecha real (la pantalla dice "sin dato"). Las
-- nuevas la toman de DEFAULT now(): ningún INSERT la nombra.
ALTER TABLE analistas ADD COLUMN IF NOT EXISTS creado_en TIMESTAMPTZ;
ALTER TABLE analistas ALTER COLUMN creado_en SET DEFAULT now();
