import { ATTACHMENTS_BY_ID } from '@/data/attachments';
import { budgetFor } from '@/data/classes';
import type { SlotId, Weapon } from '@/data/types';
import { attachmentGameName, factoryAttachments } from './loadout';
import { buildCost, type CombatRange, type LoadoutAdvice } from './recommend';

/**
 * A montagem da comunidade, lida peça por peça da página da arma.
 *
 * O botão pedia a um modelo que escolhesse as peças a partir de uma frase sobre
 * a montagem, e recebia uma montagem parecida, diferente a cada consulta. As
 * peças de verdade já estavam na página: `builds-search` agora as grava com os
 * ids do catálogo (ver `lerPecas` em `scripts/meta/montagens.mjs`), e aqui elas
 * só viram a resposta que a tela espera.
 */

export interface MontagemLida {
  /** `qualquer`: a leitura não separa por tamanho de mapa. */
  mapa: 'grande' | 'pequeno' | 'qualquer';
  pecas: Partial<Record<SlotId, string>>;
  /** Peças que a página cita e o catálogo não tem. */
  fora: string[];
}

export interface MontagensDaArma {
  url: string;
  nome: string;
  lidaEm: string;
  opcoes: MontagemLida[];
  /** As peças saíram de um texto sobre a arma, e não de uma lista: a página dela ainda não existe. */
  doTexto?: boolean;
}

const TITULO = { grande: 'mapas grandes', pequeno: 'mapas pequenos', qualquer: 'qualquer mapa' } as const;

/** Slots que se sacrificam primeiro quando a conta não fecha, do menos ao mais importante. */
const DISPENSAVEIS: SlotId[] = ['opticAccessory', 'leftRail', 'rightRail', 'ergonomics', 'magazine', 'underbarrel', 'muzzle'];

/**
 * A montagem no catálogo de hoje: peça que existe na arma, dentro do orçamento.
 *
 * O preço muda com o patch, e a página demora a acompanhar. Passando do teto,
 * sai uma peça só, a menos importante que resolva; onde havia peça de fábrica,
 * ela volta.
 */
function acertar(weapon: Weapon, lida: MontagemLida) {
  const fabrica = factoryAttachments(weapon);
  const ajustes = lida.fora.map((peca) => `${peca} ainda não está no nosso catálogo`);
  const pecas = { ...fabrica };
  for (const [slot, id] of Object.entries(lida.pecas) as [SlotId, string][]) {
    if (weapon.slots.includes(slot) && ATTACHMENTS_BY_ID.has(id)) pecas[slot] = id;
  }

  const teto = budgetFor(weapon.category);
  if (buildCost(weapon, pecas) > teto) {
    const sem = (slot: SlotId) => {
      const resto = { ...pecas };
      delete resto[slot];
      return fabrica[slot] ? { ...resto, [slot]: fabrica[slot] } : resto;
    };
    const slot =
      DISPENSAVEIS.find((s) => pecas[s] && pecas[s] !== fabrica[s] && buildCost(weapon, sem(s)) <= teto) ?? null;
    if (!slot) return null;
    const peca = ATTACHMENTS_BY_ID.get(pecas[slot]!)!;
    ajustes.push(`${attachmentGameName(peca, weapon)} ficou de fora: com o preço de hoje, a montagem passaria de ${teto} pontos`);
    return { attachments: sem(slot), ajustes };
  }
  return { attachments: pecas, ajustes };
}

/** De perto vale a de mapa pequeno; de longe, a de grande. No meio, decide o tipo da arma. */
function mapaPara(weapon: Weapon, range: CombatRange): MontagemLida['mapa'] {
  if (range === 'curta') return 'pequeno';
  if (range === 'longa') return 'grande';
  return ['smg', 'shotgun', 'pistol'].includes(weapon.category) ? 'pequeno' : 'grande';
}

/** Corta no fim da última frase inteira: a leitura é gravada com teto de tamanho. */
const frasesInteiras = (texto: string) => (/[.!?]$/.test(texto) ? texto : texto.slice(0, texto.lastIndexOf('. ') + 1)) || null;

export function sugestaoDaComunidade(
  weapon: Weapon,
  range: CombatRange,
  lidas: MontagensDaArma | undefined,
  leitura: string | null = null,
): LoadoutAdvice | null {
  if (!lidas) return null;
  const prontas = lidas.opcoes.flatMap((opcao) => {
    const acertada = acertar(weapon, opcao);
    return acertada ? [{ ...acertada, mapa: opcao.mapa }] : [];
  });
  const preferido = mapaPara(weapon, range);
  const principal = prontas.find((p) => p.mapa === preferido) ?? prontas[0];
  if (!principal) return null;

  const outra = prontas.find((p) => p.mapa !== principal.mapa);
  const igual = (a: Partial<Record<SlotId, string>>, b: Partial<Record<SlotId, string>>) =>
    weapon.slots.every((slot) => a[slot] === b[slot]);
  const repete = outra ? igual(outra.attachments, principal.attachments) : false;

  return {
    attachments: principal.attachments,
    why: {},
    reason: [
      lidas.doTexto
        ? 'Arma nova: a comunidade ainda não publicou a lista de peças. Esta montagem sai do que já se escreveu sobre ela.'
        : repete
          ? 'É a montagem que a comunidade usa tanto em mapas grandes quanto em pequenos.'
          : `É a montagem que a comunidade usa em ${TITULO[principal.mapa]}.`,
      ...principal.ajustes.map((ajuste) => `${ajuste}.`),
    ].join(' '),
    playstyle: null,
    range: { main: null, secondary: null },
    status: null,
    confidence: null,
    alternative: outra && !repete ? { label: TITULO[outra.mapa], when: null, attachments: outra.attachments } : null,
    consensus: leitura ? frasesInteiras(leitura) : null,
    changes: null,
    sources: [{ name: lidas.nome, url: lidas.url }],
    unsourced: false,
  };
}
