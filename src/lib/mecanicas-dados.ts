import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WEAPONS } from '@/data/weapons';
import { factoryAttachments } from '@/lib/loadout';
import type { SlotId, Weapon } from '@/data/types';
import { caminhoDaMira, danoDoTiro, montar, tempoParaMatar, tirosParaMatar, type ArmaMontada, type MecanicaDaArma, type Tabelas } from './mecanicas';

/**
 * As mecânicas lidas do disco, no build.
 *
 * Só componente de servidor importa daqui: são sessenta e nove arquivos, e cada
 * página precisa do seu e do placar da categoria. O resto fica fora do pacote
 * que o navegador baixa.
 */
const PASTA = join(process.cwd(), 'src', 'data', 'mecanicas');
const ler = <T>(nome: string): T => JSON.parse(readFileSync(join(PASTA, nome), 'utf8')) as T;

export const lerTabelas = () => ler<Tabelas>('_tabelas.json');
export const temMecanica = (id: string) => existsSync(join(PASTA, `${id}.json`));
export const lerMecanica = (id: string) => ler<MecanicaDaArma>(`${id}.json`);

/** A arma como sai da caixa: mira, cano, munição e carregador de fábrica. */
export function deFabrica(weapon: Weapon, mecanica: MecanicaDaArma): Partial<Record<SlotId, string>> {
  return {
    ...factoryAttachments(weapon),
    ...(mecanica.idDoPenteDeFabrica ? { magazine: mecanica.idDoPenteDeFabrica } : {}),
  };
}

export interface ArmaComMecanica {
  weapon: Weapon;
  mecanica: MecanicaDaArma;
  fabrica: ArmaMontada;
}

export function todasAsMecanicas(): ArmaComMecanica[] {
  const tabelas = lerTabelas();
  return WEAPONS.filter((w) => temMecanica(w.id)).map((weapon) => {
    const mecanica = lerMecanica(weapon.id);
    return { weapon, mecanica, fabrica: montar(mecanica, tabelas, Object.values(deFabrica(weapon, mecanica))) };
  });
}

/** Os quesitos do placar contra a categoria. */
export interface Quesito {
  id: string;
  nome: string;
  explica: string;
  /** Valor de cada arma da categoria, menor é melhor em todos. */
  valores: { id: string; nome: string; valor: number; texto: string }[];
}

const inteiro = (v: number) => Math.round(v).toLocaleString('pt-BR');

export function placar(grupo: ArmaComMecanica[]): Quesito[] {
  const ttkEm = (metros: number) => (a: ArmaMontada) => tempoParaMatar(a, tirosParaMatar(danoDoTiro(a, metros)));
  const textoDoTtk = (metros: number) => (v: number, a: ArmaMontada) => (v === 0 ? '1 tiro' : `${tirosParaMatar(danoDoTiro(a, metros))} tiros, ${inteiro(v)} ms`);
  /*
    Ferrolho e bombeamento: a mira volta inteira entre um tiro e outro, e a
    subida em sequência dá zero para todas. Ali o que se sente é o tranco.
  */
  const tranco = grupo.every(({ fabrica: { modo } }) => modo === 'ferrolho' || modo === 'bombeamento' || modo === 'semi');
  const subida = (a: ArmaMontada) => caminhoDaMira(a, 'mira', Math.min(10, a.pente)).at(-1)!.y;
  const quesitos: { id: string; nome: string; explica: string; valor: (a: ArmaMontada) => number; texto: (v: number, a: ArmaMontada) => string }[] = [
    { id: 'perto', nome: 'Mata rápido de perto', explica: 'Tempo para derrubar alguém a 5 m, acertando o peito.', valor: ttkEm(5), texto: textoDoTtk(5) },
    { id: 'longe', nome: 'Mata rápido a 50 m', explica: 'O mesmo, a 50 metros.', valor: ttkEm(50), texto: textoDoTtk(50) },
    { id: 'recuo', nome: 'Fácil de segurar', explica: tranco ? 'O quanto cada tiro empurra a mira.' : 'O quanto a mira sobe em 10 tiros seguidos se você não puxar para baixo.', valor: tranco ? (a) => a.recuo.mira.forca : subida, texto: (v) => `${tranco ? 'empurra' : 'sobe'} ${v.toFixed(1).replace('.', ',')}°` },
    { id: 'mira', nome: 'Mira rápido', explica: 'Do botão apertado até a mira pronta.', valor: (a) => a.tempoMira, texto: (v) => `${inteiro(v)} ms` },
    { id: 'corrida', nome: 'Pronta depois de correr', explica: 'Espera para poder atirar quando você para de correr.', valor: (a) => a.corrida, texto: (v) => `${inteiro(v)} ms` },
    { id: 'quadril', nome: 'Boa sem mirar', explica: 'O tamanho do cone em que a bala pode cair atirando sem usar a mira.', valor: (a) => a.cone.quadril[0], texto: (v) => `cone de ${v.toFixed(1).replace('.', ',')}°` },
  ];
  return quesitos.map(({ id, nome, explica, valor, texto }) => ({
    id, nome, explica,
    valores: grupo.map(({ weapon, fabrica }) => {
      const v = Number(valor(fabrica).toFixed(3));
      return { id: weapon.id, nome: weapon.name, valor: v, texto: texto(v, fabrica) };
    }),
  }));
}
