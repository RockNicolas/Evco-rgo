-- Isolamento da tabela nova (helper rgo_enable_rls: ver 0002_rls_tenant.sql).
SELECT rgo_enable_rls('baixa_sem_pagamento', 'obra');--> statement-breakpoint

-- Natureza sugerida pelo nome para o que já existe (mesma regra de src/features/categorias/natureza.ts).
-- É só o ponto de partida: o administrador ajusta em Categorias e nas Etapas de cada obra.
UPDATE etapa SET natureza = CASE
    WHEN n.nome ~ '\yindiret|^administracao$|administracao (local|da obra|de obra)|\ycanteiro|mobilizacao|equipe (tecnica|de apoio)|engenharia e apoio|vigilancia|seguranca do trabalho|almoxarifado|gerenciamento' THEN 'indireto'
    ELSE 'despesa' END::custo_natureza
FROM (SELECT id, btrim(translate(lower(nome), 'áàâãéêíóôõúüç', 'aaaaeeiooouuc')) AS nome FROM etapa) n
WHERE n.id = etapa.id
  AND n.nome ~ '\yindiret|^administracao$|administracao (local|da obra|de obra)|\ycanteiro|mobilizacao|equipe (tecnica|de apoio)|engenharia e apoio|vigilancia|seguranca do trabalho|almoxarifado|gerenciamento|\ydespesa|administrativ|administracao central|\yimpostos?\y|tribut|\ytaxas?\y|\yseguros?\y|juridic|contabil|comercializacao|corretagem|publicidade|marketing|\yjuros\y|\ytarifas?\y|legalizacao|cartor';--> statement-breakpoint
UPDATE categoria SET natureza = CASE
    WHEN n.nome ~ '\yindiret|^administracao$|administracao (local|da obra|de obra)|\ycanteiro|mobilizacao|equipe (tecnica|de apoio)|engenharia e apoio|vigilancia|seguranca do trabalho|almoxarifado|gerenciamento' THEN 'indireto'
    WHEN n.nome ~ '\ydespesa|administrativ|administracao central|\yimpostos?\y|tribut|\ytaxas?\y|\yseguros?\y|juridic|contabil|comercializacao|corretagem|publicidade|marketing|\yjuros\y|\ytarifas?\y|legalizacao|cartor' THEN 'despesa'
    WHEN categoria.grupo = 'mao_obra_indireta' THEN 'indireto'
    ELSE 'direto' END::custo_natureza
FROM (SELECT id, btrim(translate(lower(nome), 'áàâãéêíóôõúüç', 'aaaaeeiooouuc')) AS nome FROM categoria) n
WHERE n.id = categoria.id AND categoria.grupo <> 'receita';
