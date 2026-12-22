-- Empresa e cliente passam a LER importações e integrações da própria empresa.
-- A escrita continua só do administrador (política já criada em 0004).

DROP POLICY IF EXISTS importacao_leitura ON importacao;--> statement-breakpoint
CREATE POLICY importacao_leitura ON importacao FOR SELECT TO rgo_app
  USING ((SELECT app_is_admin()) OR empresa_id = ANY ((SELECT app_empresa_ids())::text[]));--> statement-breakpoint

DROP POLICY IF EXISTS importacao_erro_leitura ON importacao_erro;--> statement-breakpoint
CREATE POLICY importacao_erro_leitura ON importacao_erro FOR SELECT TO rgo_app
  USING ((SELECT app_is_admin()) OR empresa_id = ANY ((SELECT app_empresa_ids())::text[]));--> statement-breakpoint

DROP POLICY IF EXISTS integracao_leitura ON integracao;--> statement-breakpoint
CREATE POLICY integracao_leitura ON integracao FOR SELECT TO rgo_app
  USING ((SELECT app_is_admin()) OR empresa_id = ANY ((SELECT app_membro_empresa_ids())::text[]));--> statement-breakpoint

DROP POLICY IF EXISTS integracao_obra_leitura ON integracao_obra;--> statement-breakpoint
CREATE POLICY integracao_obra_leitura ON integracao_obra FOR SELECT TO rgo_app
  USING ((SELECT app_is_admin()) OR empresa_id = ANY ((SELECT app_membro_empresa_ids())::text[]));--> statement-breakpoint

DROP POLICY IF EXISTS sincronizacao_leitura ON sincronizacao;--> statement-breakpoint
CREATE POLICY sincronizacao_leitura ON sincronizacao FOR SELECT TO rgo_app
  USING ((SELECT app_is_admin()) OR empresa_id = ANY ((SELECT app_membro_empresa_ids())::text[]));
