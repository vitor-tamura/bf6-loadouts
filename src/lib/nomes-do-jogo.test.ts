import { describe, expect, it } from 'vitest';
import { ATTACHMENTS_BY_ID, attachmentsForWeapon } from '@/data/attachments';
import nomes from '@/data/nomes-do-jogo.json';
import { WEAPONS, WEAPONS_BY_ID } from '@/data/weapons';
import { attachmentGameName, attachmentSubtitle } from './loadout';

const peca = (id: string) => ATTACHMENTS_BY_ID.get(id)!;
const arma = (id: string) => WEAPONS_BY_ID.get(id)!;

describe('attachmentGameName', () => {
  it('usa o nome do jogo e deixa o português como apoio', () => {
    const cano = [...attachmentsForWeapon(arma('m4a1')).get('barrel')!].find((p) => p.originalName === '11.5" Commando')!;
    expect(attachmentGameName(cano, arma('m4a1'))).toBe('11.5" Commando');
    expect(attachmentSubtitle(cano, arma('m4a1'))).toBe('Cano Curto');
  });

  it('troca o nome conforme a arma', () => {
    expect(attachmentGameName(peca('barrel-cryogenic'), arma('m16a4'))).toBe('18" Cryogenic');
    expect(attachmentGameName(peca('barrel-cryogenic'), arma('ak-205'))).toBe('314mm Cryogenic');
  });

  it('não repete embaixo o nome de cima', () => {
    const mira = [...attachmentsForWeapon(arma('m4a1')).get('sight')!].find((p) => p.originalName === '1P87 1.50x')!;
    expect(attachmentSubtitle(mira, arma('m4a1'))).toBeNull();
  });

  it('não dá o mesmo nome a duas peças do mesmo slot numa arma', () => {
    const repetidos = WEAPONS.flatMap((w) =>
      [...attachmentsForWeapon(w)].flatMap(([slot, pecas]) => {
        const lista = pecas.map((p) => attachmentGameName(p, w));
        return lista.filter((n, i) => lista.indexOf(n) !== i).map((n) => `${w.id}/${slot}: ${n}`);
      }),
    );
    expect(repetidos).toEqual([]);
  });

  it('só cita peças e armas que existem no cadastro', () => {
    const ids = [...Object.keys(nomes.geral), ...Object.values(nomes.porArma).flatMap((m) => Object.keys(m))];
    expect(ids.filter((id) => !ATTACHMENTS_BY_ID.has(id))).toEqual([]);
    expect(Object.keys(nomes.porArma).filter((id) => !WEAPONS_BY_ID.has(id))).toEqual([]);
  });
});
