import Image from "next/image";
import { useId } from "react";
import { cn } from "@/lib/utils";

/** Marca do EVCO: o arquivo em public/, o mesmo do ícone da aba. */
export function LogoEvco({ tamanho = 40, className }: { tamanho?: number; className?: string }) {
  return <Image src="/logo-evco.svg" alt="" width={tamanho} height={tamanho} unoptimized className={cn("shrink-0", className)} />;
}

/** As barras e a seta do ícone, sem o quadro: sobre o azul do menu ele viraria uma mancha escura. Mesmas formas de public/logo-evco.svg. */
export function SimboloEvco({ className }: { className?: string }) {
  const ouro = useId();
  return (
    <svg aria-hidden viewBox="28 18 110 96" className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id={ouro} gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="140" y2="140">
          <stop offset="0" stopColor="#F8E7B5" />
          <stop offset="0.5" stopColor="#D4AF62" />
          <stop offset="1" stopColor="#9C7532" />
        </linearGradient>
      </defs>
      <path d="M34 112V96L58 84V112Z" fill="#8A6A2E" />
      <path d="M68 112V80L92 68V112Z" fill="#C29C52" />
      <path d="M102 112V62L126 50V112Z" fill={`url(#${ouro})`} />
      <path d="M30 70L118 30.2" fill="none" stroke={`url(#${ouro})`} strokeWidth="7" />
      <path d="M136 22L111 20L121 42Z" fill={`url(#${ouro})`} />
    </svg>
  );
}

const LETRAS = (
  <>
    <path d="M20 0H0V28H20M0 14H16" />
    <path transform="translate(30 0)" d="M0 0L11 28L22 0" />
    <path transform="translate(60 0)" d="M21 4C18 1 15 0 12 0C4 0 0 6 0 14S4 28 12 28C15 28 18 27 21 24" />
    <path transform="translate(90 0)" d="M11 0C4 0 0 6 0 14S4 28 11 28S22 22 22 14S18 0 11 0Z" />
  </>
);

/** O nome com as letras do ícone: o traço dourado e o brilho claro, sem a sombra. */
export function LetrasEvco({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="-4 -4 120 36" fill="none" strokeLinejoin="round" strokeLinecap="round" className={cn("shrink-0", className)}>
      <g stroke="#E9CD85" strokeWidth="7">
        {LETRAS}
      </g>
      <g stroke="#FFF8E1" strokeWidth="1.3" transform="translate(-0.8 -0.9)">
        {LETRAS}
      </g>
    </svg>
  );
}
