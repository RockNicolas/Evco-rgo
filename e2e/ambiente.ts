/**
 * Onde o e2e sobe o sistema. Se a porta 3000 já estiver ocupada por outro programa, rode com
 * `E2E_PORT` (ex.: 3200): sem isso os testes conversariam com o programa errado.
 */
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa o ambiente do processo
}
export const PORTA = process.env.E2E_PORT ?? "3000";
export const ENDERECO = `http://localhost:${PORTA}`;
