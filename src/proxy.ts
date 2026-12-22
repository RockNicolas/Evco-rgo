import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Redirecionamento otimista pela presença do cookie de sessão. NÃO é a barreira de segurança:
 * cada página, Server Action e Route Handler valida a sessão de verdade (requireContext).
 *
 * Só manda PARA o login, nunca para fora dele: o cookie pode não valer mais (sessão vencida, revogada ou de outro
 * banco), e tirar essa pessoa do /login a devolveria para lá sem fim. Quem já entrou é encaminhado pela própria
 * página de login, que confere a sessão.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const temCookie = Boolean(getSessionCookie(request));
  const emLogin = pathname === "/login" || pathname === "/primeiro-acesso";

  if (!temCookie && !emLogin) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Fora do proxy: API (auth, health, webhooks têm autenticação própria), assets e arquivos estáticos.
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
