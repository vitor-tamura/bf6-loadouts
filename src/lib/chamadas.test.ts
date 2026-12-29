import { describe, expect, it } from 'vitest';
import { WEAPONS } from '@/data/weapons';
import { chamadasDaArma, cruzam, FOTO, RESPIRO } from './chamadas';

/**
 * As linhas da montagem saem de pontos marcados a olho em cada foto. O teste não
 * confere se o ponto está na peça certa — isso é ver a tela —, e sim que nenhuma
 * arma, nem a que chega sem marca, fica sem chamada, com ponto fora da foto ou
 * com linhas embaralhadas.
 */
const armas = WEAPONS.filter((arma) => arma.slots.length > 0);

describe('chamadas da montagem', () => {
  it('dá uma chamada para cada slot, com o ponto dentro da foto', () => {
    for (const arma of armas) {
      const { cima, baixo } = chamadasDaArma(arma, arma.slots);
      const todas = [...cima, ...baixo];
      expect(todas.map((c) => c.slot).sort(), arma.id).toEqual([...arma.slots].sort());
      for (const { x, y } of todas) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(FOTO.largura);
        expect(y).toBeGreaterThanOrEqual(RESPIRO);
        expect(y).toBeLessThanOrEqual(FOTO.altura + RESPIRO);
      }
    }
  });

  it('não cruza linha com linha dentro da mesma fileira', () => {
    for (const arma of armas) {
      const { cima, baixo } = chamadasDaArma(arma, arma.slots);
      for (const [fileira, borda] of [[cima, 0], [baixo, FOTO.altura + 2 * RESPIRO]] as const) {
        for (const [i, a] of fileira.entries()) {
          for (const b of fileira.slice(i + 1)) {
            expect(cruzam([a.saida, borda, a.x, a.y], [b.saida, borda, b.x, b.y]), `${arma.id}: ${a.slot} × ${b.slot}`).toBe(false);
          }
        }
      }
    }
  });

  it('arma sem marca usa a foto de uma parecida', () => {
    const nova = { ...armas[0], id: 'arma-da-proxima-temporada' };
    expect(chamadasDaArma(nova, nova.slots).cima.length).toBeGreaterThan(0);
  });
});
