-- Cada empresa ganha um schema próprio dentro do banco principal: o "banco" dela.
-- Os dados de domínio continuam nas tabelas compartilhadas, isolados por RLS; o schema
-- guarda o cadastro da empresa e é o espaço dela no Postgres.

ALTER TABLE "organization" ADD COLUMN "schema_nome" text;--> statement-breakpoint

CREATE OR REPLACE FUNCTION rgo_schema_da_empresa(p_empresa_id text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT 'emp_' || regexp_replace(p_empresa_id, '[^a-zA-Z0-9]', '_', 'g');
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION rgo_provisionar_banco_empresa(p_empresa_id text) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nome text := rgo_schema_da_empresa(p_empresa_id);
BEGIN
  IF p_empresa_id IS NULL OR p_empresa_id = '' OR nome !~ '^emp_[A-Za-z0-9_]+$' OR length(nome) > 63 THEN
    RAISE EXCEPTION 'id de empresa inválido para o banco';
  END IF;
  EXECUTE format('CREATE SCHEMA IF NOT EXISTS %I', nome);
  EXECUTE format('REVOKE ALL ON SCHEMA %I FROM PUBLIC', nome);
  EXECUTE format('GRANT USAGE ON SCHEMA %I TO rgo_app', nome);
  EXECUTE format(
    'CREATE TABLE IF NOT EXISTS %I.cadastro (
      empresa_id text PRIMARY KEY,
      criado_em timestamptz NOT NULL DEFAULT now()
    )',
    nome
  );
  EXECUTE format('REVOKE ALL ON TABLE %I.cadastro FROM PUBLIC', nome);
  EXECUTE format('GRANT SELECT ON TABLE %I.cadastro TO rgo_app', nome);
  EXECUTE format('INSERT INTO %I.cadastro (empresa_id) VALUES ($1) ON CONFLICT DO NOTHING', nome)
    USING p_empresa_id;
  RETURN nome;
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION rgo_apagar_banco_empresa(p_schema text) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_schema IS NULL OR p_schema !~ '^emp_[A-Za-z0-9_]+$' THEN
    RETURN;
  END IF;
  EXECUTE format('DROP SCHEMA IF EXISTS %I CASCADE', p_schema);
END;
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION rgo_organization_banco() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.schema_nome := rgo_provisionar_banco_empresa(NEW.id);
    RETURN NEW;
  END IF;
  PERFORM rgo_apagar_banco_empresa(COALESCE(OLD.schema_nome, rgo_schema_da_empresa(OLD.id)));
  RETURN OLD;
END;
$$;--> statement-breakpoint

DROP TRIGGER IF EXISTS organization_banco_ins ON organization;--> statement-breakpoint
CREATE TRIGGER organization_banco_ins
  BEFORE INSERT ON organization
  FOR EACH ROW
  EXECUTE FUNCTION rgo_organization_banco();--> statement-breakpoint

DROP TRIGGER IF EXISTS organization_banco_del ON organization;--> statement-breakpoint
CREATE TRIGGER organization_banco_del
  AFTER DELETE ON organization
  FOR EACH ROW
  EXECUTE FUNCTION rgo_organization_banco();--> statement-breakpoint

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM organization LOOP
    UPDATE organization SET schema_nome = rgo_provisionar_banco_empresa(r.id) WHERE id = r.id;
  END LOOP;
END $$;--> statement-breakpoint

ALTER TABLE "organization" ALTER COLUMN "schema_nome" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS organization_schema_nome_uidx ON organization (schema_nome);--> statement-breakpoint

REVOKE ALL ON FUNCTION rgo_schema_da_empresa(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION rgo_provisionar_banco_empresa(text) FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION rgo_apagar_banco_empresa(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION rgo_schema_da_empresa(text) TO rgo_app;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION rgo_provisionar_banco_empresa(text) TO rgo_app;
