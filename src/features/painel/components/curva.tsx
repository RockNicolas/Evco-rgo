"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { mesPorExtenso, rotuloMes } from "@/features/dashboards/periodo";
import { formatPct } from "@/lib/percent";
import { cn } from "@/lib/utils";
import type { PontoDaCurva } from "../calculos";

const config = {
  previsto: { label: "Previsto", color: "var(--entra)" },
  executado: { label: "Executado", color: "var(--entra)" },
  pago: { label: "Pago sobre o orçado", color: "var(--pago)" },
} satisfies ChartConfig;
type Serie = keyof typeof config;

const curto = (mes: string) => rotuloMes(mes).replace("/20", "/");

/** Traço da legenda e do balão: a linha tracejada é o previsto, mesmo para quem não distingue as cores. */
const Traco = ({ serie }: { serie: Serie }) => (
  <svg aria-hidden width="20" height="8" className="shrink-0">
    <line x1="1" x2="19" y1="4" y2="4" stroke={config[serie].color} strokeWidth={serie === "executado" ? 3.5 : 2.25} strokeDasharray={serie === "previsto" ? "5 3" : undefined} />
  </svg>
);

/** Curva da obra: previsto e executado (avanço físico) e pago (custo pago sobre o orçado), acumulados. */
export function CurvaDaObra({ curva, mesAtual, className }: { curva: PontoDaCurva[]; mesAtual: string; className?: string }) {
  const series = (Object.keys(config) as Serie[]).filter((s) => curva.some((p) => p[s] !== null));
  const maior = Math.max(10_000, ...curva.flatMap((p) => [p.previsto ?? 0, p.executado ?? 0, p.pago ?? 0]));
  const topo = Math.ceil(maior / 2_500) * 2_500;
  const ultimo = (s: Serie) => curva.findLastIndex((p) => p[s] !== null);
  return (
    <div className="grid flex-1 gap-2">
      <ChartContainer config={config} className={cn("aspect-auto h-56 w-full", className)} role="img" aria-label="Previsto, executado e pago, acumulados mês a mês">
        <LineChart data={curva} margin={{ left: 0, right: 16, top: 22, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--linha)" />
          <XAxis dataKey="mes" tickFormatter={curto} tickLine={false} axisLine={{ stroke: "var(--border)" }} tickMargin={6} minTickGap={28} />
          <YAxis domain={[0, topo]} ticks={Array.from({ length: topo / 2_500 + 1 }, (_, i) => i * 2_500)} tickFormatter={(v) => formatPct(Number(v), 0)} width={42} tickLine={false} axisLine={false} />
          {curva.some((p) => p.mes === mesAtual) && <ReferenceLine x={mesAtual} stroke="var(--muted-foreground)" strokeDasharray="2 3" label={{ value: "hoje", position: "top", fontSize: 13, fill: "var(--muted-foreground)" }} />}
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(_, itens) => mesPorExtenso(String((itens?.[0]?.payload as PontoDaCurva | undefined)?.mes ?? ""))}
                formatter={(valor, nome) => (
                  <span className="flex w-full items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Traco serie={nome as Serie} />
                      {config[nome as Serie].label}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">{formatPct(Math.round(Number(valor)), 1)}</span>
                  </span>
                )}
              />
            }
          />
          {series.map((s) => (
            <Line
              key={s}
              dataKey={s}
              type="monotone"
              stroke={config[s].color}
              strokeWidth={s === "executado" ? 3.5 : 2.25}
              strokeDasharray={s === "previsto" ? "6 4" : undefined}
              connectNulls
              isAnimationActive={false}
              activeDot={{ r: 4 }}
              dot={({ cx, cy, index, key }) =>
                s !== "previsto" && index === ultimo(s) && cy !== null ? <circle key={key} cx={cx} cy={cy} r={4.5} fill={config[s].color} stroke="var(--card)" strokeWidth={2} /> : <g key={key} />
              }
            />
          ))}
        </LineChart>
      </ChartContainer>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {series.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <Traco serie={s} />
            {config[s].label}
          </li>
        ))}
      </ul>
    </div>
  );
}
