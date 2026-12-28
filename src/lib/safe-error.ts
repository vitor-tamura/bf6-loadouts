/**
 * A mensagem de um erro, sem a chave de API dentro.
 *
 * Parece paranoia, mas o próprio `fetch` põe a chave na mensagem: uma chave
 * salva com quebra de linha no meio vira cabeçalho inválido, e o erro cita o
 * valor inteiro — `Headers.append: "Bearer sk-…" is an invalid header value`.
 * Toda mensagem de erro das rotas de IA passa por aqui antes de ir ao log.
 */

const KEY_NAMES = ['OPENROUTER_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'] as const;

const MASK = '***';
/** Pedaço menor que isto não identifica chave e apagaria texto comum. */
const MIN_PIECE = 6;

export function safeErrorMessage(error: unknown): string {
  let message = error instanceof Error ? error.message : String(error);

  for (const name of KEY_NAMES) {
    const key = process.env[name]?.trim();
    if (!key) continue;
    // A chave inteira e cada linha dela: a mensagem pode citar só um pedaço.
    for (const piece of [key, ...key.split(/\s+/)]) {
      if (piece.length >= MIN_PIECE) message = message.replaceAll(piece, MASK);
    }
  }

  // Rede de segurança para o que não veio das variáveis acima.
  return message.replace(/Bearer\s+[^\s"']+/gi, `Bearer ${MASK}`);
}
