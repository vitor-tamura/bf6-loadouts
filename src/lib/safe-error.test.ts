import { afterEach, describe, expect, it, vi } from 'vitest';
import { chat } from './openrouter';
import { generate } from './gemini';
import { safeErrorMessage } from './safe-error';

/** O erro de verdade do `fetch`, e não um texto imitado: é ele que cita a chave. */
async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('deveria ter falhado');
}

afterEach(() => vi.unstubAllEnvs());

describe('safeErrorMessage', () => {
  it('esconde a chave do OpenRouter que o fetch cita ao recusar o cabeçalho', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'FALSA-primeira\nFALSA-segunda');
    const error = await errorOf(chat({ model: 'x', prompt: 'x', maxTokens: 1 } as Parameters<typeof chat>[0]));
    expect((error as Error).message).toContain('FALSA-primeira');
    expect(safeErrorMessage(error)).not.toContain('FALSA');
  });

  it('esconde a chave do Gemini no mesmo caso', async () => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'FALSA-primeira\nFALSA-segunda');
    const error = await errorOf(generate({ model: 'x', prompt: 'x', maxTokens: 1 } as Parameters<typeof generate>[0]));
    expect((error as Error).message).toContain('FALSA-primeira');
    expect(safeErrorMessage(error)).not.toContain('FALSA');
  });

  it('esconde um Bearer que não está nas variáveis de ambiente', () => {
    expect(safeErrorMessage(new Error('recusado: "Bearer outra-chave-qualquer"'))).toBe('recusado: "Bearer ***"');
  });

  it('mantém a mensagem comum e aceita o que não é Error', () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'FALSA-inteira');
    expect(safeErrorMessage(new Error('429 Rate limit exceeded'))).toBe('429 Rate limit exceeded');
    expect(safeErrorMessage('texto solto')).toBe('texto solto');
  });
});
