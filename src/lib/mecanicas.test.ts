import { describe, expect, it } from 'vitest';
import { WEAPONS } from '@/data/weapons';
import { attachmentsForWeapon } from '@/data/attachments';
import type { SlotId } from '@/data/types';
import { caminhoDaMira, coneDeCadaTiro, encaixar, faixas, faltaPara, montar, soltarIncompativeis, tempoParaMatar, tirosParaMatar, treinar } from './mecanicas';
import { deFabrica, lerMecanica, lerTabelas, temMecanica, todasAsMecanicas } from './mecanicas-dados';
import { mudancas } from './metricas';

/*
  Nenhum valor do jogo escrito aqui: os números mudam a cada patch, e a rotina
  que os grava roda estes testes antes de publicar. O que se testa é a relação
  entre eles.
*/
const tabelas = lerTabelas();
const armas = todasAsMecanicas();
const uma = armas.find((a) => a.weapon.id === 'b36a4') ?? armas[0];

describe('os dados', () => {
  it('toda arma de fogo com ficha monta sem número quebrado', () => {
    expect(armas.length).toBeGreaterThan(50);
    for (const { weapon, fabrica } of armas) {
      const numeros = [fabrica.tempoMira, fabrica.corrida, fabrica.saque, fabrica.velocidade, fabrica.recuo.mira.forca, fabrica.cone.quadril[0], fabrica.pente, fabrica.rpm, fabrica.cabeca];
      expect(numeros.every((n) => Number.isFinite(n) && n > 0), weapon.id).toBe(true);
    }
  });

  it('quase toda peça que o site oferece tem o efeito lido', () => {
    const sem = armas.flatMap(({ weapon, mecanica }) =>
      [...attachmentsForWeapon(weapon).values()].flat().filter((p) => !mecanica.pecas[p.id]).map((p) => `${weapon.id}:${p.id}`),
    );
    expect(sem.length, sem.join(', ')).toBeLessThan(armas.length);
  });

  it('nenhuma peça de fábrica fica sem o que exige', () => {
    for (const { weapon, mecanica } of armas) {
      const montagem = deFabrica(weapon, mecanica);
      for (const id of Object.values(montagem)) expect(faltaPara(mecanica, id, montagem), `${weapon.id}:${id}`).toEqual([]);
    }
  });

  it('só arma de corpo a corpo fica sem ficha, salvo a que acabou de chegar', () => {
    expect(WEAPONS.filter((w) => w.category === 'melee').some((w) => temMecanica(w.id))).toBe(false);
  });
});

describe('o motor', () => {
  it('as faixas cobrem a distância inteira sem buraco', () => {
    for (const { weapon, fabrica } of armas) {
      const lista = faixas(fabrica);
      expect(lista[0].de).toBe(0);
      expect(lista.at(-1)!.ate).toBeNull();
      lista.slice(1).forEach((f, i) => expect(f.de, weapon.id).toBe(lista[i].ate));
    }
  });

  it('degrau de recuo a mais é mira que sobe menos', () => {
    const peca = Object.entries(uma.mecanica.pecas).find(([, e]) => (e.recuoMira ?? 0) >= 3)!;
    const com = montar(uma.mecanica, tabelas, [...Object.values(deFabrica(uma.weapon, uma.mecanica)), peca[0]]);
    expect(caminhoDaMira(com, 'mira', 10).at(-1)!.y).toBeLessThan(caminhoDaMira(uma.fabrica, 'mira', 10).at(-1)!.y);
    expect(mudancas(uma.fabrica, com).find((m) => m.metrica.id === 'recuoMira')?.melhora).toBe(true);
  });

  it('puxar a mira por inteiro anula a subida média', () => {
    const solta = caminhoDaMira(uma.fabrica, 'mira', 15).at(-1)!.y;
    expect(Math.abs(caminhoDaMira(uma.fabrica, 'mira', 15, { controle: 1 }).at(-1)!.y)).toBeLessThan(solta * 0.01);
  });

  it('o cone nunca sai do mínimo e do máximo', () => {
    for (const { fabrica } of armas) {
      const cone = coneDeCadaTiro(fabrica, 'quadril', false, 20);
      expect(Math.min(...cone)).toBeGreaterThanOrEqual(fabrica.cone.quadril[0]);
      expect(Math.max(...cone)).toBeLessThanOrEqual(fabrica.cone.quadril[1]);
    }
  });

  it('a mesma semente dá o mesmo alvo', () => {
    const opcoes = { postura: 'mira', movendo: false, distancia: 20, controle: 0.6, tiros: 20, semente: 3 } as const;
    expect(treinar(uma.fabrica, opcoes)).toEqual(treinar(uma.fabrica, opcoes));
  });

  it('rajada soma a pausa entre uma e outra', () => {
    const rajada = armas.find((a) => a.fabrica.modo === 'rajada' && a.fabrica.rajadasPorMinuto > 0);
    if (!rajada) return;
    const n = rajada.fabrica.tirosPorRajada;
    expect(tempoParaMatar(rajada.fabrica, n + 1) - tempoParaMatar(rajada.fabrica, n)).toBeGreaterThan(60000 / rajada.fabrica.rpm);
  });

  it('dano que fecha 100 na conta exata não pede um tiro a mais', () => {
    expect(tirosParaMatar(100 / 3)).toBe(3);
    expect(tirosParaMatar(100 / 7)).toBe(7);
  });
});

describe('encaixar', () => {
  it('ocupar o trilho único tira o que estava no outro lado', () => {
    const alvo = armas.find((a) => a.mecanica.disputam.length);
    if (!alvo) return;
    const porSlot = attachmentsForWeapon(alvo.weapon);
    const [a, b] = alvo.mecanica.disputam.filter((s) => porSlot.get(s)?.length) as SlotId[];
    if (!b) return;
    const antes = { [a]: porSlot.get(a)![0].id };
    const { montagem, sairam } = encaixar(alvo.mecanica, antes, b, porSlot.get(b)![0].id);
    expect(montagem[a]).toBeUndefined();
    expect(sairam).toEqual([antes[a]]);
  });

  it('tirar a peça exigida derruba a que dependia dela', () => {
    for (const { weapon, mecanica } of armas) {
      const dependente = Object.entries(mecanica.pecas).find(([, e]) => e.exige?.length === 1 && !e.exige[0].includes(mecanica.idDoPenteDeFabrica!));
      if (!dependente) continue;
      const todas = [...attachmentsForWeapon(weapon)].flatMap(([slot, l]) => l.map((p) => ({ slot: slot as SlotId, id: p.id })));
      const exigida = todas.find((p) => dependente[1].exige![0].includes(p.id));
      const dela = todas.find((p) => p.id === dependente[0]);
      if (!exigida || !dela) continue;
      const { montagem } = encaixar(mecanica, { [exigida.slot]: exigida.id, [dela.slot]: dela.id }, exigida.slot, null);
      expect(montagem[dela.slot], weapon.id).toBeUndefined();
    }
  });

  it('montagem de fora sai sem peça solta, e nunca perde a obrigatória', () => {
    for (const { weapon, mecanica } of armas) {
      // Uma peça de cada slot, a última da lista: o pior caso de um link antigo.
      const cheia = Object.fromEntries([...attachmentsForWeapon(weapon)].map(([slot, l]) => [slot, l.at(-1)!.id])) as Partial<Record<SlotId, string>>;
      const { montagem, sairam } = soltarIncompativeis(mecanica, cheia);
      for (const id of Object.values(montagem)) expect(faltaPara(mecanica, id, montagem), `${weapon.id}:${id}`).toEqual([]);
      expect(mecanica.disputam.filter((s) => montagem[s]).length, weapon.id).toBeLessThanOrEqual(1);
      expect(Object.keys(montagem).length + sairam.length).toBe(Object.keys(cheia).length);
      for (const slot of ['sight', 'barrel', 'magazine', 'ammo'] as const) if (cheia[slot]) expect(montagem[slot], `${weapon.id}:${slot}`).toBe(cheia[slot]);
    }
  });

  it('slot de carregador vazio vale como o de fábrica', () => {
    for (const { mecanica } of armas) {
      const deFabricaId = mecanica.idDoPenteDeFabrica;
      const peca = Object.entries(mecanica.pecas).find(([, e]) => e.exige?.some((l) => l.includes(deFabricaId!)));
      if (peca) expect(faltaPara(mecanica, peca[0], {}).some((l) => l.includes(deFabricaId!))).toBe(false);
    }
  });

  it('ler a mecânica de uma arma devolve a dela', () => {
    expect(lerMecanica(uma.weapon.id).id).toBe(uma.weapon.id);
  });
});
