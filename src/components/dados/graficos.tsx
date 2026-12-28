'use client';

import { useEffect, useRef, useState } from 'react';
import { BOM, RUIM } from './blocos';
import { emCm, type GrupoDeRecuo } from '@/lib/mecanicas';
import { numero } from '@/lib/metricas';

export interface Linha {
  nome: string;
  cor: string;
  valores: number[];
  tracejada?: boolean;
}

/**
 * A largura real do quadro.
 *
 * O desenho usa um pixel por unidade: esticar um `viewBox` fixo deixava o texto
 * do eixo com sete pixels no celular e vinte e dois no computador.
 */
function useLargura(inicial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(inicial);
  useEffect(() => {
    const alvo = ref.current;
    if (!alvo) return;
    const observador = new ResizeObserver(([e]) => setLargura(Math.max(220, Math.round(e.contentRect.width))));
    observador.observe(alvo);
    return () => observador.disconnect();
  }, []);
  return [ref, largura] as const;
}

/** Linhas por número do tiro, com o tiro escolhido marcado. */
export function LinhaPorTiro({ linhas, tiro, unidade, descricao, marca }: { linhas: Linha[]; tiro: number; unidade: string; descricao: string; marca?: { valor: number; nome: string } }) {
  const [ref, L] = useLargura(560);
  const A = 210;
  const m = { e: 40, d: 12, t: 12, b: 26 };
  const total = Math.max(...linhas.map((l) => l.valores.length));
  const topo = Math.max(...linhas.flatMap((l) => l.valores), 0.01) * 1.12;
  const passo = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].find((p) => topo / p <= 5) ?? 500;
  const x = (i: number) => m.e + (total <= 1 ? 0 : (i / (total - 1)) * (L - m.e - m.d));
  const y = (v: number) => A - m.b - (v / topo) * (A - m.t - m.b);
  const marcasX = [...new Set([1, ...Array.from({ length: L < 420 ? 3 : 5 }, (_, i) => Math.round(((i + 1) * total) / (L < 420 ? 3 : 5)))])].filter((v) => v >= 1);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-[12px]" style={{ color: 'var(--text-soft)' }}>
        {linhas.map((l) => (
          <span key={l.nome} className="inline-flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden><line x1="0" x2="18" y1="3" y2="3" stroke={l.cor} strokeWidth="2.5" strokeDasharray={l.tracejada ? '4 3' : undefined} /></svg>
            {l.nome}
          </span>
        ))}
      </figcaption>
      <div ref={ref} className="min-w-0 overflow-hidden">
      <svg width={L} height={A} viewBox={`0 0 ${L} ${A}`} className="block max-w-full" role="img" aria-label={descricao}>
        {Array.from({ length: Math.floor(topo / passo) + 1 }, (_, i) => i * passo).map((v) => (
          <g key={v}>
            <line x1={m.e} x2={L - m.d} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} />
            <text x={m.e - 6} y={y(v) + 4} textAnchor="end" fontSize={12} fill="var(--text-dim)">{numero(v, passo < 1 ? 1 : 0)}</text>
          </g>
        ))}
        {marcasX.map((v) => (
          <text key={v} x={x(v - 1)} y={A - 8} textAnchor={v === total ? 'end' : 'middle'} fontSize={12} fill="var(--text-dim)">{v === 1 ? '1º tiro' : v}</text>
        ))}
        {marca && marca.valor < topo && (
          <g>
            <line x1={m.e} x2={L - m.d} y1={y(marca.valor)} y2={y(marca.valor)} stroke="var(--text-soft)" strokeDasharray="2 4" />
            <text x={L - m.d} y={y(marca.valor) - 5} textAnchor="end" fontSize={12} fill="var(--text-soft)">{marca.nome}</text>
          </g>
        )}
        <line className="traco-vivo" style={{ transform: `translateX(${x(tiro - 1)}px)` }} x1={0} x2={0} y1={m.t} y2={A - m.b} stroke="var(--text-soft)" strokeWidth={1} />
        {linhas.map((l) => (
          <g key={l.nome}>
            <path className="traco-vivo" d={`M${l.valores.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}`} fill="none" stroke={l.cor} strokeWidth={2.5} strokeLinejoin="round" strokeDasharray={l.tracejada ? '6 5' : undefined} />
            {l.valores[tiro - 1] !== undefined && <circle className="traco-vivo" cx={x(tiro - 1)} cy={y(l.valores[tiro - 1])} r={4.5} fill={l.cor} stroke="var(--bg)" strokeWidth={1.5} />}
          </g>
        ))}
      </svg>
      </div>
      <p className="sr-only">{unidade}</p>
    </figure>
  );
}

/** O leque: para onde cada tiro pode empurrar a mira. */
export function LequeDoRecuo({ recuo }: { recuo: GrupoDeRecuo }) {
  const R = 92;
  const ponta = (g: number, r = R) => ({ x: Math.sin((g * Math.PI) / 180) * r, y: -Math.cos((g * Math.PI) / 180) * r });
  const a = ponta(recuo.direcao - recuo.variacao);
  const b = ponta(recuo.direcao + recuo.variacao);
  const c = ponta(recuo.direcao, R * 0.96);
  const lado = Math.abs(recuo.direcao) < 1 ? 'reto para cima' : `para cima e ${numero(Math.abs(recuo.direcao))}° para a ${recuo.direcao > 0 ? 'direita' : 'esquerda'}`;
  return (
    <figure className="min-w-0">
      <svg viewBox="-110 -112 220 134" className="mx-auto block w-full max-w-[280px]" role="img" aria-label={`Cada tiro empurra a mira ${lado}, variando ${numero(recuo.variacao)} graus para cada lado.`}>
        <line x1={0} x2={0} y1={0} y2={-R - 8} stroke="var(--border)" strokeDasharray="3 4" />
        <path className="traco-vivo" d={`M0 0 L${a.x} ${a.y} A${R} ${R} 0 0 1 ${b.x} ${b.y} Z`} fill="var(--accent)" fillOpacity={0.22} stroke="var(--accent)" strokeOpacity={0.6} />
        <path className="traco-vivo" d={`M0 0 L${c.x} ${c.y}`} stroke="var(--accent)" strokeWidth={3.5} strokeLinecap="round" />
        <circle r={5} fill="var(--text)" />
        <text y={17} textAnchor="middle" fontSize={12} fill="var(--text-dim)">sua mira</text>
      </svg>
      <figcaption className="text-center text-[13px] leading-snug" style={{ color: 'var(--text-soft)' }}>
        Empurra {lado}. A direção varia ±{numero(recuo.variacao)}° por tiro.
      </figcaption>
    </figure>
  );
}

/** Os cones em tamanho real no alvo, com a cabeça como régua. */
export function ConesNoAlvo({ cones, distancia }: { cones: { nome: string; graus: number; cor: string }[]; distancia: number }) {
  const cabeca = 14;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {cones.map((c) => {
        const raio = emCm(c.graus, distancia);
        // A escala é uma só: o quadro mostra 90 cm, e o que passa disso encosta na borda.
        const cabe = raio <= 88;
        return (
          <figure key={c.nome} className="bevel-sm min-w-0 p-2" style={{ background: 'var(--surface-raised)' }}>
            <svg viewBox="-90 -90 180 180" className="mx-auto block w-full max-w-[170px]" role="img" aria-label={`${c.nome}: a bala cai a até ${numero(raio)} cm da mira.`}>
              <circle r={cabeca} fill="color-mix(in oklab, var(--text) 26%, transparent)" />
              <circle className="traco-vivo" r={cabe ? Math.max(raio, 1.2) : 88} fill={c.cor} fillOpacity={0.2} stroke={c.cor} strokeWidth={2.5} strokeDasharray={cabe ? undefined : '5 5'} />
              <circle r={1.6} fill="var(--text)" />
            </svg>
            <figcaption className="mt-1 text-center">
              <span className="block text-[13px] leading-tight font-medium">{c.nome}</span>
              <span className="text-[12px] tabular-nums" style={{ color: 'var(--text-soft)' }}>até {raio < 10 ? numero(raio, 1) : numero(raio)} cm da mira</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

/** Barras de tempo, com a marca da arma de fábrica. */
export function BarrasDeTempo({ itens }: { itens: { nome: string; explica: string; valor: number | null; fabrica: number | null; texto: string }[] }) {
  const presentes = itens.filter((i) => i.valor !== null);
  const maximo = Math.max(...presentes.flatMap((i) => [i.valor!, i.fabrica ?? 0]));
  return (
    <ul className="space-y-2.5">
      {presentes.map((i) => {
        const mudou = i.fabrica !== null && Math.abs(i.fabrica - i.valor!) > 0.5;
        return (
          <li key={i.nome}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-sm">
                {i.nome} <span className="text-[12px]" style={{ color: 'var(--text-dim)' }}>{i.explica}</span>
              </span>
              <span key={i.texto} className="valor-vivo font-display shrink-0 text-lg leading-none font-semibold tabular-nums" style={{ color: mudou ? (i.valor! < i.fabrica! ? BOM : RUIM) : undefined }}>{i.texto}</span>
            </div>
            <div className="relative h-3" style={{ background: 'var(--border-soft)' }}>
              <span className="absolute inset-y-0 left-0 transition-[width] duration-300 ease-[var(--ease-snap)]" style={{ width: `${(i.valor! / maximo) * 100}%`, background: 'var(--accent)' }} />
              {mudou && <span aria-hidden className="absolute -inset-y-0.5 w-[3px]" style={{ left: `calc(${(i.fabrica! / maximo) * 100}% - 1.5px)`, background: 'var(--text)' }} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
