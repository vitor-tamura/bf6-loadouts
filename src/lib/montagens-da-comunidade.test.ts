import { describe, expect, it } from 'vitest';
import arquivo from '@/data/builds-live.json';
import { ATTACHMENTS_BY_ID, attachmentsForWeapon } from '@/data/attachments';
import { budgetFor } from '@/data/classes';
import type { SlotId } from '@/data/types';
import { WEAPONS_BY_ID } from '@/data/weapons';
import { factoryAttachments } from './loadout';
import { sugestaoDaComunidade, type MontagensDaArma } from './montagens-da-comunidade';
import { buildCost } from './recommend';

const montagens = arquivo.montagens as unknown as Record<string, MontagensDaArma>;
const arma = WEAPONS_BY_ID.get('m16a4')!;
const daArma = (slot: SlotId) => attachmentsForWeapon(arma).get(slot)!;

const lida = (opcoes: MontagensDaArma['opcoes']): MontagensDaArma => ({ url: 'https://exemplo.com/m16a4', nome: 'Exemplo', lidaEm: '2026-12-29', opcoes });

describe('sugestão da comunidade', () => {
  it('é montável no jogo em toda arma lida', () => {
    for (const [id, lidas] of Object.entries(montagens)) {
      const weapon = WEAPONS_BY_ID.get(id);
      if (!weapon) continue;
      const sugestao = sugestaoDaComunidade(weapon, 'media', lidas);
      // Preço novo pode tornar uma montagem impossível; aí ela some, não aparece errada.
      if (!sugestao) continue;
      for (const montagem of [sugestao.attachments, ...(sugestao.alternative ? [sugestao.alternative.attachments] : [])]) {
        expect(buildCost(weapon, montagem), id).toBeLessThanOrEqual(budgetFor(weapon.category));
        for (const [slot, peca] of Object.entries(montagem)) expect(ATTACHMENTS_BY_ID.get(peca)?.slot, `${id} ${peca}`).toBe(slot);
      }
      expect(sugestao.sources).toEqual([{ name: lidas.nome, url: lidas.url }]);
    }
  });

  it('entrega as peças da página, e a do outro mapa como alternativa', () => {
    const [boca, outraBoca] = daArma('muzzle');
    const lidas = lida([
      { mapa: 'grande', pecas: { muzzle: boca.id }, fora: [] },
      { mapa: 'pequeno', pecas: { muzzle: outraBoca.id }, fora: [] },
    ]);
    const longe = sugestaoDaComunidade(arma, 'longa', lidas)!;
    expect(longe.attachments).toEqual({ ...factoryAttachments(arma), muzzle: boca.id });
    expect(longe.alternative?.attachments.muzzle).toBe(outraBoca.id);
    expect(sugestaoDaComunidade(arma, 'curta', lidas)!.attachments.muzzle).toBe(outraBoca.id);
  });

  it('montagens iguais nos dois mapas não viram alternativa', () => {
    const pecas = { muzzle: daArma('muzzle')[0].id };
    const sugestao = sugestaoDaComunidade(arma, 'media', lida([{ mapa: 'grande', pecas, fora: [] }, { mapa: 'pequeno', pecas, fora: [] }]))!;
    expect(sugestao.alternative).toBeNull();
  });

  it('diz quando a página cita peça que o catálogo não tem', () => {
    const sugestao = sugestaoDaComunidade(arma, 'media', lida([{ mapa: 'grande', pecas: { muzzle: daArma('muzzle')[0].id }, fora: ['PEÇA NOVA (Cano)'] }]))!;
    expect(sugestao.reason).toContain('PEÇA NOVA (Cano)');
  });

  it('avisa quando as peças saíram de um texto', () => {
    const pecas = { muzzle: daArma('muzzle')[0].id };
    const sugestao = sugestaoDaComunidade(arma, 'curta', { ...lida([{ mapa: 'qualquer', pecas, fora: [] }]), doTexto: true })!;
    expect(sugestao.attachments.muzzle).toBe(pecas.muzzle);
    expect(sugestao.reason).toContain('Arma nova');
    expect(sugestao.alternative).toBeNull();
  });

  it('arma sem página fica sem sugestão, para quem chama decidir', () => {
    expect(sugestaoDaComunidade(arma, 'media', undefined)).toBeNull();
  });
});
