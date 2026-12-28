'use client';

import { Input, Select, Slider } from 'antd';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { AppHeader } from '@/components/header';
import { SeasonTag } from '@/components/season-tag';
import { SiteFooter } from '@/components/site-footer';
import { WeaponPreview } from '@/components/weapon-preview';
import { CATEGORY_NAMES, SHORT_CATEGORY_NAMES } from '@/data/classes';
import { CATEGORY_ORDER, WEAPONS_BY_ID } from '@/data/weapons';
import type { WeaponCategory } from '@/data/types';
import type { Faixa } from '@/lib/mecanicas';
import { numero } from '@/lib/metricas';
import { BUILDER_PATH, LOADOUT_PARAM } from '@/lib/share';
import { ESTILO_DO_SLIDER } from './blocos';
import { FaixasDeDano } from './faixas-de-dano';

export interface LinhaDeDados {
  id: string;
  faixas: Faixa[];
  rpm: number;
  pente: number;
  velocidade: number;
  recarga: number | null;
  porCartucho: boolean;
  recuo: number;
  tempoMira: number;
}

type Ordem = 'ttk' | 'recuo' | 'mira' | 'pente' | 'velocidade' | 'nome';
const ORDENS: { value: Ordem; label: string }[] = [
  { value: 'ttk', label: 'Mata mais rápido na distância' },
  { value: 'recuo', label: 'Menor recuo por tiro' },
  { value: 'mira', label: 'Mira mais rápido' },
  { value: 'pente', label: 'Mais balas' },
  { value: 'velocidade', label: 'Bala mais rápida' },
  { value: 'nome', label: 'Nome' },
];

const naDistancia = (l: LinhaDeDados, m: number) => l.faixas.find((f) => f.ate === null || m <= f.ate)!;

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Todas as armas pela pergunta que importa: quem mata mais rápido *aqui*.
 *
 * A distância é o primeiro controle porque é ela que muda a resposta — a
 * melhor arma a cinco metros raramente é a melhor a cinquenta.
 */
export function ListaDeDados({ linhas }: { linhas: LinhaDeDados[] }) {
  const [distancia, setDistancia] = useState(20);
  const [categoria, setCategoria] = useState<WeaponCategory | 'all'>('all');
  const [ordem, setOrdem] = useState<Ordem>('ttk');
  const [busca, setBusca] = useState('');

  // Link antigo: `/armas/?l=…` levava ao catálogo com a montagem.
  useEffect(() => {
    const codigo = new URLSearchParams(window.location.search).get(LOADOUT_PARAM);
    if (codigo) window.location.replace(`${BUILDER_PATH}?${LOADOUT_PARAM}=${codigo}`);
  }, []);

  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim());
    const nome = (l: LinhaDeDados) => WEAPONS_BY_ID.get(l.id)!.name;
    const valor: Record<Exclude<Ordem, 'nome'>, (l: LinhaDeDados) => number> = {
      ttk: (l) => naDistancia(l, distancia).ttk,
      recuo: (l) => l.recuo,
      mira: (l) => l.tempoMira,
      pente: (l) => -l.pente,
      velocidade: (l) => -l.velocidade,
    };
    return linhas
      .filter((l) => (categoria === 'all' || WEAPONS_BY_ID.get(l.id)!.category === categoria) && semAcento(nome(l)).includes(termo))
      .sort((x, y) => (ordem === 'nome' ? 0 : valor[ordem](x) - valor[ordem](y)) || nome(x).localeCompare(nome(y), 'pt-BR'));
  }, [linhas, busca, categoria, ordem, distancia]);

  return (
    <div className="min-h-dvh">
      <AppHeader subtitle="Dados das armas" />
      <main className="mx-auto max-w-[1200px] px-3 py-3">
        <div className="card bevel mb-3 p-3 sm:p-4">
          <h2 className="font-display text-2xl leading-tight font-semibold sm:text-3xl">Qual arma mata mais rápido na sua distância?</h2>
          <p className="mt-1 max-w-[68ch] text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
            Escolha a que distância você costuma brigar. A régua de cada arma mostra quantos tiros no peito ela precisa, de 0 a 100 m. Toque numa arma para ver recuo, alvo de treino e o efeito de cada acessório.
          </p>
          <div className="mt-3 flex items-center gap-4">
            <span className="w-[86px] shrink-0 text-[13px]" style={{ color: 'var(--text-soft)' }}>Distância<span className="font-display block text-2xl leading-tight font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>{distancia} m</span></span>
            <Slider styles={ESTILO_DO_SLIDER} className="min-w-0 flex-1" min={0} max={100} step={5} value={distancia} onChange={setDistancia} tooltip={{ open: false }} ariaLabelForHandle="Distância em metros" />
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_280px]">
            <Input type="search" allowClear value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar arma…" aria-label="Buscar arma" className="bevel-sm touch" />
            <Select value={ordem} onChange={setOrdem} options={ORDENS} aria-label="Ordenar por" className="touch w-full" />
          </div>
          <div className="scroll-x mt-2 flex gap-1.5 pb-1">
            {(['all', ...CATEGORY_ORDER.filter((c) => c !== 'melee')] as const).map((c) => (
              <button key={c} type="button" aria-pressed={categoria === c} onClick={() => setCategoria(c)} className="chip bevel-sm touch shrink-0 px-3 text-[13px]" style={{ background: categoria === c ? 'var(--accent)' : 'var(--surface-raised)', color: categoria === c ? '#0b0b0e' : 'var(--text-soft)', border: '1px solid var(--border)', fontWeight: categoria === c ? 600 : 500 }}>
                {c === 'all' ? 'Todas' : SHORT_CATEGORY_NAMES[c]}
              </button>
            ))}
          </div>
        </div>

        {!visiveis.length && <p className="card bevel p-4 text-sm">Nenhuma arma com esse nome{categoria === 'all' ? '' : ` em ${CATEGORY_NAMES[categoria]}`}.</p>}

        <ol className="space-y-2">
          {visiveis.map((l) => {
            const weapon = WEAPONS_BY_ID.get(l.id)!;
            const f = naDistancia(l, distancia);
            return (
              <li key={l.id}>
                <Link href={`/armas/${l.id}/`} className="card bevel grid items-center gap-x-4 gap-y-2 p-2.5 sm:p-3 md:grid-cols-[210px_minmax(0,1fr)_230px]">
                  <span className="flex items-center gap-3 md:block">
                    <WeaponPreview weapon={weapon} className="w-[120px] shrink-0 md:w-full" />
                    <span className="min-w-0 md:mt-1 md:block">
                      <span className="flex items-center gap-2"><span className="font-display text-xl leading-tight font-semibold">{weapon.name}</span><SeasonTag season={weapon.season} size="sm" /></span>
                      <span className="block text-[12px]" style={{ color: 'var(--text-dim)' }}>{SHORT_CATEGORY_NAMES[weapon.category]}</span>
                    </span>
                  </span>
                  <span className="block min-w-0">
                    <span className="mb-1 block text-sm" style={{ color: 'var(--text-soft)' }}>
                      A {distancia} m: <strong style={{ color: 'var(--text)' }}>{f.tiros} {f.tiros === 1 ? 'tiro' : 'tiros'}{f.tiros > 1 && `, ${numero(f.ttk)} ms`}</strong>
                    </span>
                    <FaixasDeDano faixas={l.faixas} maximo={100} compacta />
                  </span>
                  <span className="grid grid-cols-4 gap-x-3 gap-y-1 text-[12px] md:grid-cols-2" style={{ color: 'var(--text-dim)' }}>
                    {[
                      ['Cadência', numero(l.rpm)],
                      ['Balas', numero(l.pente)],
                      ['Recuo', `${numero(l.recuo, 2)}°`],
                      [l.porCartucho ? 'Cartucho' : 'Recarga', l.recarga === null ? '—' : `${numero(l.recarga, 1)} s`],
                    ].map(([nome, v]) => (
                      <span key={nome}>{nome}<span className="block text-[15px] leading-tight font-semibold tabular-nums" style={{ color: 'var(--text)' }}>{v}</span></span>
                    ))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <SiteFooter note="Armas com as peças de fábrica, contra 100 de vida, com todos os tiros no peito. Nas escopetas, com todos os chumbos acertando." />
      </main>
    </div>
  );
}
