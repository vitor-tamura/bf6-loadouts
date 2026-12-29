import { encaixesDaArma, type Ponto } from '@/data/encaixes';
import type { SlotId, Weapon } from '@/data/types';

/**
 * Onde cada chamada da montagem fica, e a linha que a liga à arma.
 *
 * As caixas formam duas fileiras, uma em cima e outra embaixo da foto. Em cima
 * vai o que se monta por cima ou na ponta; embaixo, o que pende da arma. Dentro
 * da fileira, a ordem é a que não cruza linha e deixa cada caixa mais perto da
 * peça dela — por isso muda de arma para arma: numa bullpup o carregador fica
 * atrás do punho.
 */

/** A foto da arma, em pixels. As coordenadas das linhas usam a mesma escala. */
export const FOTO = { largura: 1366, altura: 409 } as const;
/** Espaço entre a foto e cada fileira, por onde a linha corre livre. */
export const RESPIRO = 62;

const EM_CIMA: readonly SlotId[] = ['muzzle', 'barrel', 'rightRail', 'sight', 'opticAccessory'];

export interface Chamada {
  slot: SlotId;
  /** O ponto na arma, na escala do desenho (com o respiro de cima somado). */
  x: number;
  y: number;
  /** De onde a linha sai: o meio da caixa. */
  saida: number;
}

export interface Chamadas {
  cima: Chamada[];
  baixo: Chamada[];
}

function permutacoes<T>(lista: T[]): T[][] {
  if (lista.length < 2) return [lista];
  return lista.flatMap((item, i) => permutacoes([...lista.slice(0, i), ...lista.slice(i + 1)]).map((resto) => [item, ...resto]));
}

type Reta = [ax: number, ay: number, bx: number, by: number];

export function cruzam([ax, ay, bx, by]: Reta, [cx, cy, dx, dy]: Reta): boolean {
  const lado = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return (
    lado(ax, ay, bx, by, cx, cy) !== lado(ax, ay, bx, by, dx, dy) &&
    lado(cx, cy, dx, dy, ax, ay) !== lado(cx, cy, dx, dy, bx, by)
  );
}

const saidaDa = (i: number, total: number) => ((i + 0.5) / total) * FOTO.largura;

function arrumar(slots: SlotId[], pontos: Record<string, Ponto>, topo: boolean): Chamada[] {
  const borda = topo ? 0 : FOTO.altura + 2 * RESPIRO;
  const alvo = (slot: SlotId) => ({
    x: (pontos[slot][0] / 100) * FOTO.largura,
    y: (pontos[slot][1] / 100) * FOTO.altura + RESPIRO,
  });

  let melhor: Chamada[] = [];
  let menor = Infinity;
  for (const ordem of permutacoes(slots)) {
    const fileira = ordem.map((slot, i) => ({ slot, ...alvo(slot), saida: saidaDa(i, ordem.length) }));
    let nota = fileira.reduce((soma, c) => soma + Math.abs(c.x - c.saida), 0);
    for (const [i, a] of fileira.entries()) {
      for (const b of fileira.slice(i + 1)) {
        if (cruzam([a.saida, borda, a.x, a.y], [b.saida, borda, b.x, b.y])) nota += 10_000;
      }
    }
    if (nota < menor) {
      menor = nota;
      melhor = fileira;
    }
  }
  return melhor;
}

export function chamadasDaArma(weapon: Weapon, slots: SlotId[]): Chamadas {
  const pontos = encaixesDaArma(weapon.id, weapon.category);
  return {
    cima: arrumar(slots.filter((slot) => EM_CIMA.includes(slot)), pontos, true),
    baixo: arrumar(slots.filter((slot) => !EM_CIMA.includes(slot)), pontos, false),
  };
}
