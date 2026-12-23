import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // O círculo com o N do Next só aparece no desenvolvimento e cobre o rodapé do menu.
  devIndicators: false,
  // Cada empresa abre em `{slug}.localhost` no desenvolvimento.
  allowedDevOrigins: ["*.localhost"],
  // `standalone` só na imagem Docker (NEXT_OUTPUT definido no Dockerfile): no Windows
  // ele exige privilégio de symlink e quebra o `pnpm build` local.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
};

export default nextConfig;
