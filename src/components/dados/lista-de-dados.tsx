'use client';

import { Card, Empty, Input, Select, Slider } from 'antd';
import Link from 'next/link';
import { memo, useEffect, useMemo, useState } from 'react';
import { Chip } from '@/components/chip';
import { AppHeader } from '@/components/header';
import { SeasonTag } from '@/components/season-tag';
import { SiteFooter } from '@/components/site-footer';
import { WeaponPreview } from '@/components/weapon-preview';
import { CATEGORY_NAMES, SHORT_CATEGORY_NAMES } from '@/data/classes';
import { CATEGORY_ORDER, WEAPONS_BY_ID } from '@/data/weapons';
import type { WeaponCategory } from '@/data/types';
import type { Faixa } from '@/lib/mecanicas';
import { numero } from '@/lib/metricas';
import { useReordenar } from '@/lib/usar-reordenar';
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
  /*
    O controle anda na hora; a lista espera ele parar. Reordenar 69 armas a cada
    passo do arraste engasgava, e ninguém lê um ranking que ainda está mudando.
  */
  const [distanciaDaLista, setDistanciaDaLista] = useState(distancia);
  useEffect(() => {
    const espera = setTimeout(() => setDistanciaDaLista(distancia), 170);
    return () => clearTimeout(espera);
  }, [distancia]);
  const [categoria, setCategoria] = useState<WeaponCategory | 'all'>('all');
  const [ordem, setOrdem] = useState<Ordem>('ttk');
  const [busca, setBusca] = useState('');

  // Link antigo: `/armas/?l=…` levava ao catálogo com a montagem.
  useEffect(() => {
    const codigo = new URLSearchParams(window.location.search).get(LOADOUT_PARAM);
    if (codigo) window.location.replace(`${BUILDER_PATH}?${LOADOUT_PARAM}=${codigo}`);
  }, []);

  const contagem = useMemo(() => {
    const total: Partial<Record<WeaponCategory | 'all', number>> = { all: linhas.length };
    for (const l of linhas) {
      const c = WEAPONS_BY_ID.get(l.id)!.category;
      total[c] = (total[c] ?? 0) + 1;
    }
    return total;
  }, [linhas]);

  const visiveis = useMemo(() => {
    const termo = semAcento(busca.trim());
    const nome = (l: LinhaDeDados) => WEAPONS_BY_ID.get(l.id)!.name;
    const valor: Record<Exclude<Ordem, 'nome'>, (l: LinhaDeDados) => number> = {
      ttk: (l) => naDistancia(l, distanciaDaLista).ttk,
      recuo: (l) => l.recuo,
      mira: (l) => l.tempoMira,
      pente: (l) => -l.pente,
      velocidade: (l) => -l.velocidade,
    };
    return linhas
      .filter((l) => (categoria === 'all' || WEAPONS_BY_ID.get(l.id)!.category === categoria) && semAcento(nome(l)).includes(termo))
      .sort((x, y) => (ordem === 'nome' ? 0 : valor[ordem](x) - valor[ordem](y)) || nome(x).localeCompare(nome(y), 'pt-BR'));
  }, [linhas, busca, categoria, ordem, distanciaDaLista]);

  const ordenada = useReordenar<HTMLOListElement>(visiveis);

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
              <Chip key={c} active={categoria === c} onClick={() => setCategoria(c)} count={contagem[c] ?? 0}>
                {c === 'all' ? 'Todas' : SHORT_CATEGORY_NAMES[c]}
              </Chip>
            ))}
          </div>
        </div>

        {!visiveis.length && (
          <Card className="card bevel" style={{ borderColor: 'var(--border-soft)' }}>
            <Empty description={`Nenhuma arma com esse nome${categoria === 'all' ? '' : ` em ${CATEGORY_NAMES[categoria]}`}.`} />
          </Card>
        )}

        <ol ref={ordenada} className="space-y-2">
          {visiveis.map((l) => (
            <li key={l.id} data-mover={l.id}>
              <Linha linha={l} faixa={naDistancia(l, distanciaDaLista)} distancia={distanciaDaLista} />
            </li>
          ))}
        </ol>
        <SiteFooter note="Armas com as peças de fábrica, contra 100 de vida, com todos os tiros no peito. Nas escopetas, com todos os chumbos acertando." />
      </main>
    </div>
  );
}

/**
 * Uma arma da lista.
 *
 * O texto da distância é a única coisa que muda enquanto se arrasta o controle;
 * a régua e a foto, separadas em `Regua` e memorizadas, ficam como estão.
 */
const Linha = memo(function Linha({ linha: l, faixa: f, distancia }: { linha: LinhaDeDados; faixa: Faixa; distancia: number }) {
  const weapon = WEAPONS_BY_ID.get(l.id)!;
  return (
                <Link href={`/armas/${l.id}/`} className="surge-ao-rolar block">
                  <Card
                    variant="outlined"
                    className="card card-solido bevel"
                    style={{ borderColor: 'var(--border-soft)' }}
                    classNames={{ body: 'grid items-center gap-x-4 gap-y-2 p-2.5! sm:p-3! md:grid-cols-[210px_minmax(0,1fr)_230px]' }}
                  >
                  <span className="flex items-center gap-3 md:block">
                    <Foto weapon={weapon} className="w-[120px] shrink-0 md:w-full" />
                    <span className="min-w-0 md:mt-1 md:block">
                      <span className="flex items-center gap-2"><span className="font-display text-xl leading-tight font-semibold">{weapon.name}</span><SeasonTag season={weapon.season} size="sm" /></span>
                      <span className="block text-[12px]" style={{ color: 'var(--text-dim)' }}>{SHORT_CATEGORY_NAMES[weapon.category]}</span>
                    </span>
                  </span>
                  <span className="block min-w-0">
                    <span className="mb-1 block text-sm" style={{ color: 'var(--text-soft)' }}>
                      A {distancia} m: <strong key={`${f.tiros}-${f.ttk}`} className="valor-vivo" style={{ color: 'var(--text)' }}>{f.tiros} {f.tiros === 1 ? 'tiro' : 'tiros'}{f.tiros > 1 && `, ${numero(f.ttk)} ms`}</strong>
                    </span>
                    <Regua faixas={l.faixas} maximo={100} compacta />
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
                  </Card>
                </Link>
  );
});

const Regua = memo(FaixasDeDano);
const Foto = memo(WeaponPreview);
