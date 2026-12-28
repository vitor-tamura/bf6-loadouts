'use client';

import { motion } from 'motion/react';
import { ALVO, type Impacto, type Parte, type Ponto } from '@/lib/mecanicas';

/** Uma cor por parte: a mesma no alvo e na legenda. */
export const COR_DA_PARTE: Record<Parte, string> = {
  cabeca: 'var(--color-positive)',
  tronco: 'var(--accent-light)',
  membros: 'var(--season-info, var(--color-cyan-400))',
  fora: 'var(--text-dim)',
};

const CORPO = { cabeca: 'Cabeça', tronco: 'Peito', membros: 'Braço, perna e barriga' } as const;

/** O soldado do alvo. Cada parte pode ganhar uma cor própria e um texto. */
export function Soldado({ preencher }: { preencher: (parte: Exclude<Parte, 'fora'>) => string }) {
  const { cabeca, tronco, barriga, bracos, pernas } = ALVO;
  const borda = { stroke: 'var(--border)', strokeWidth: 1 };
  return (
    <g>
      {[-1, 1].map((l) => (
        <rect key={`p${l}`} x={l < 0 ? -pernas.meiaLargura : pernas.vao} y={-pernas.ate} width={pernas.meiaLargura - pernas.vao} height={pernas.ate - pernas.de} rx={5} fill={preencher('membros')} {...borda} />
      ))}
      {[-1, 1].map((l) => (
        <rect key={`b${l}`} x={l < 0 ? -bracos.ate : bracos.de} y={-bracos.cima} width={bracos.ate - bracos.de} height={bracos.cima - bracos.baixo} rx={6} fill={preencher('membros')} {...borda} />
      ))}
      <rect x={-barriga.meiaLargura} y={-barriga.ate} width={barriga.meiaLargura * 2} height={barriga.ate - barriga.de} fill={preencher('membros')} {...borda} />
      <rect x={-tronco.meiaLargura} y={-tronco.ate} width={tronco.meiaLargura * 2} height={tronco.ate - tronco.de} rx={7} fill={preencher('tronco')} {...borda} />
      <circle cx={0} cy={-cabeca.y} r={cabeca.raio} fill={preencher('cabeca')} {...borda} />
    </g>
  );
}

/** O dano de cada parte escrito sobre o corpo. */
export function DanoNoCorpo({ dano, cabeca, membros }: { dano: number; cabeca: number; membros: number }) {
  const f = (v: number) => v.toFixed(0);
  const linhas = [
    { parte: 'cabeca' as const, y: -ALVO.cabeca.y, valor: dano * cabeca },
    { parte: 'tronco' as const, y: 0, valor: dano },
    { parte: 'membros' as const, y: 78, valor: dano * membros },
  ];
  return (
    <svg viewBox="-42 -62 230 196" className="w-full max-w-[340px]" role="img" aria-label={linhas.map((l) => `${CORPO[l.parte]}: ${f(l.valor)} de dano`).join('; ')}>
      <Soldado preencher={(p) => `color-mix(in oklab, ${COR_DA_PARTE[p]} 34%, var(--surface-raised))`} />
      {linhas.map((l) => (
        <g key={l.parte}>
          <line x1={l.parte === 'cabeca' ? 15 : l.parte === 'tronco' ? 23 : 21} x2={58} y1={l.y} y2={l.y} stroke={COR_DA_PARTE[l.parte]} strokeWidth={1.4} />
          <text x={63} y={l.y + 5} fontSize={19} fontWeight={700} fill="var(--text)" style={{ fontFamily: 'var(--font-display)' }}>{f(l.valor)}</text>
          <text x={63} y={l.y + 19} fontSize={10.5} fill="var(--text-soft)">{CORPO[l.parte]}</text>
        </g>
      ))}
    </svg>
  );
}

/** O alvo com os tiros de um pente. */
export function Alvo({ impactos, mira, ateOTiro, distancia, disparo }: {
  impactos: Impacto[];
  mira: Ponto[];
  ateOTiro: number;
  distancia: number;
  /** A rajada em curso: cada bala aparece no tempo dela. `null` mostra tudo parado. */
  disparo: { rodada: number; tempos: number[] } | null;
}) {
  const duracao = disparo ? disparo.tempos[ateOTiro - 1] ?? 0 : 0;
  const visiveis = impactos.filter((i) => i.tiro <= ateOTiro);
  const caminho = mira.slice(0, ateOTiro);
  const ultimo = caminho.at(-1);
  const JANELA = { x: -125, y: -150, l: 250, a: 285 };
  const dentro = (p: Ponto) => p.x > JANELA.x && p.x < JANELA.x + JANELA.l && -p.y > JANELA.y && -p.y < JANELA.y + JANELA.a;
  const forade = visiveis.filter((p) => !dentro(p)).length;
  const raio = impactos.length > 80 ? 1.7 : 2.6;
  return (
    <div className="relative">
      <svg viewBox={`${JANELA.x} ${JANELA.y} ${JANELA.l} ${JANELA.a}`} className="block w-full" style={{ background: 'var(--surface-raised)', maxHeight: 520 }} role="img" aria-label={`Alvo a ${distancia} metros com ${visiveis.filter((v) => v.parte !== 'fora').length} de ${visiveis.length} tiros acertados.`}>
        <Soldado preencher={(p) => (p === 'cabeca' ? 'color-mix(in oklab, var(--text) 20%, var(--surface))' : 'color-mix(in oklab, var(--text) 12%, var(--surface))')} />
        <polyline key={`linha-${disparo?.rodada}`} className={disparo ? 'surge-seco' : undefined} style={disparo ? { animationDelay: `${duracao}ms` } : undefined} points={caminho.map((p) => `${p.x},${-p.y}`).join(' ')} fill="none" stroke="var(--text)" strokeOpacity={0.55} strokeWidth={1} strokeLinejoin="round" />
        {visiveis.map((p, i) => (
          <circle key={disparo ? `${disparo.rodada}-${i}` : i} className={disparo ? 'impacto' : 'traco-vivo'} style={disparo ? { animationDelay: `${disparo.tempos[p.tiro - 1]}ms` } : undefined} cx={p.x} cy={-p.y} r={raio} fill={COR_DA_PARTE[p.parte]} fillOpacity={p.tiro === ateOTiro ? 1 : 0.8} stroke="var(--bg)" strokeWidth={0.6} />
        ))}
        {ultimo && (
          <motion.g
            key={`mira-${disparo?.rodada}`}
            stroke="var(--text)"
            strokeWidth={1.3}
            initial={false}
            // Na rajada a mira percorre o recuo; parada, desliza até o tiro escolhido.
            animate={disparo && duracao ? { x: caminho.map((p) => p.x), y: caminho.map((p) => -p.y) } : { x: ultimo.x, y: -ultimo.y }}
            transition={disparo && duracao ? { duration: duracao / 1000, times: caminho.map((_, i) => disparo.tempos[i] / duracao), ease: 'linear' } : { duration: 0.18 }}
          >
            <line x1={-9} x2={-3} y1={0} y2={0} />
            <line x1={3} x2={9} y1={0} y2={0} />
            <line x1={0} x2={0} y1={-9} y2={-3} />
            <line x1={0} x2={0} y1={3} y2={9} />
          </motion.g>
        )}
      </svg>
      {forade > 0 && (
        <span className="absolute right-2 bottom-2 px-1.5 py-0.5 text-[12px]" style={{ background: 'var(--bg)', color: 'var(--text-soft)' }}>
          {forade} {forade === 1 ? 'tiro caiu' : 'tiros caíram'} fora do quadro
        </span>
      )}
    </div>
  );
}
