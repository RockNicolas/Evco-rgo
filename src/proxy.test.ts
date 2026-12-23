import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

/** Cookie que o proxy não sabe se vale: sessão vencida, revogada ou de outro banco. */
const COOKIE = "better-auth.session_token=nao-vale-mais";

const pedir = (caminho: string, cookie?: string) =>
  proxy(new NextRequest(`http://localhost:3000${caminho}`, { headers: cookie ? { cookie } : {} }));

const destino = (resposta: Response) => resposta.headers.get("location");

describe("proxy", () => {
  it.each(["/login", "/login?next=%2Fobras", "/primeiro-acesso"])(
    "deixa %s abrir mesmo com cookie, senão um cookie que não vale mais vira loop",
    (caminho) => {
      expect(destino(pedir(caminho, COOKIE))).toBeNull();
    },
  );

  it("sem cookie, manda para o login guardando o destino", () => {
    expect(destino(pedir("/admin/integracoes"))).toBe("http://localhost:3000/login?next=%2Fadmin%2Fintegracoes");
    expect(destino(pedir("/"))).toBe("http://localhost:3000/login");
    expect(destino(pedir("/login"))).toBeNull();
  });

  it("com cookie, deixa a página conferir a sessão", () => {
    expect(destino(pedir("/dashboard", COOKIE))).toBeNull();
  });

  it("no endereço da empresa, o primeiro acesso volta para o login", () => {
    const pedido = new NextRequest("http://aurora.localhost:3000/primeiro-acesso", { headers: { host: "aurora.localhost:3000" } });
    expect(destino(proxy(pedido))).toBe("http://aurora.localhost:3000/login");
  });
});
