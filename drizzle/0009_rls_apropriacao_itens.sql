-- Isolamento das tabelas novas (helper rgo_enable_rls: ver 0002_rls_tenant.sql).
SELECT rgo_enable_rls('lancamento_apropriacao', 'obra');--> statement-breakpoint
SELECT rgo_enable_rls('orcamento_item', 'obra');--> statement-breakpoint

-- Lançamentos já trazidos do ERP: a chave antiga só tinha o número da parcela, que no Sienge se repete
-- a cada título. Aqui ela ganha o número do título (estava na descrição): out:9001:... vira
-- out:5001/9001:... Nada é apagado; a próxima sincronização confere os valores.
UPDATE lancamento SET
  titulo = substring(descricao from '\(t.tulo ([0-9]+)\)'),
  parcela = split_part(id_origem, ':', 2),
  id_origem = split_part(id_origem, ':', 1) || ':' || substring(descricao from '\(t.tulo ([0-9]+)\)') || '/'
    || substring(id_origem from position(':' in id_origem) + 1)
WHERE origem = 'erp' AND id_origem ~ '^(out|inc):[0-9]+:' AND descricao ~ '\(t.tulo [0-9]+\)';
