CREATE TABLE "orcamento_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	"unidade_codigo" text DEFAULT '' NOT NULL,
	"unidade_nome" text,
	"codigo" text NOT NULL,
	"descricao" text,
	"agrupador" boolean DEFAULT false NOT NULL,
	"unidade_medida" text,
	"quantidade" numeric(18, 4),
	"valor_orcado_centavos" bigint NOT NULL,
	"planejado_bps" integer,
	"medido_bps" integer,
	"origem" "origem" DEFAULT 'manual' NOT NULL,
	"item_origem" text,
	"id_origem" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orcamento_item_valor_nao_negativo" CHECK ("orcamento_item"."valor_orcado_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lancamento_apropriacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"lancamento_id" uuid NOT NULL,
	"unidade_codigo" text DEFAULT '' NOT NULL,
	"unidade_nome" text,
	"item_codigo" text DEFAULT '' NOT NULL,
	"item_nome" text,
	"percentual_bps" integer,
	"valor_centavos" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "integracao_obra_obra_uidx";--> statement-breakpoint
ALTER TABLE "integracao_obra" ADD COLUMN "planejamento_lido_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sincronizacao" ADD COLUMN "chamadas_rest" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sincronizacao" ADD COLUMN "chamadas_bulk" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "titulo" text;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "parcela" text;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "tipo_baixa" text;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "movimenta_caixa" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "orcamento_item" ADD CONSTRAINT "orcamento_item_obra_empresa_fk" FOREIGN KEY ("obra_id","empresa_id") REFERENCES "public"."obra"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_id_obra_empresa_uq" UNIQUE("id","obra_id","empresa_id");--> statement-breakpoint
ALTER TABLE "lancamento_apropriacao" ADD CONSTRAINT "apropriacao_lancamento_fk" FOREIGN KEY ("lancamento_id","obra_id","empresa_id") REFERENCES "public"."lancamento"("id","obra_id","empresa_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "orcamento_item_obra_idx" ON "orcamento_item" USING btree ("obra_id","vigente","unidade_codigo");--> statement-breakpoint
CREATE UNIQUE INDEX "orcamento_item_origem_uidx" ON "orcamento_item" USING btree ("empresa_id","origem","id_origem") WHERE "orcamento_item"."id_origem" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "apropriacao_unica_uidx" ON "lancamento_apropriacao" USING btree ("lancamento_id","unidade_codigo","item_codigo");--> statement-breakpoint
CREATE INDEX "apropriacao_obra_item_idx" ON "lancamento_apropriacao" USING btree ("obra_id","unidade_codigo","item_codigo");--> statement-breakpoint
CREATE INDEX "integracao_obra_obra_idx" ON "integracao_obra" USING btree ("integracao_id","obra_id");--> statement-breakpoint
CREATE INDEX "lancamento_obra_liquidacao_idx" ON "lancamento" USING btree ("obra_id","data_liquidacao");--> statement-breakpoint
CREATE INDEX "lancamento_titulo_idx" ON "lancamento" USING btree ("integracao_id","tipo","titulo","parcela") WHERE "lancamento"."titulo" is not null;
