'use client';

import { useMemo, useState } from 'react';
import { SLOTS_BY_ID } from '@/data/classes';
import type { Attachment, SlotId, Weapon } from '@/data/types';
import { chamadasDaArma, FOTO, RESPIRO, type Chamada } from '@/lib/chamadas';
import { attachmentCost, attachmentGameName } from '@/lib/loadout';
import { AttachmentThumb } from './attachment-thumb';
import { WeaponPreview } from './weapon-preview';

/**
 * A arma no meio, com uma chamada para cada lugar que recebe peça.
 *
 * É a leitura da bancada do jogo: a linha mostra onde a peça vai antes de o
 * nome do slot dizer. A caixa, a linha e o ponto são um controle só — passar
 * por um acende os três, e o clique em qualquer um abre as peças daquele lugar.
 *
 * O desenho das linhas usa a escala da foto, e a área que o contém guarda a
 * mesma proporção. Assim nada é medido em JavaScript e a linha acerta o ponto
 * em qualquer largura.
 */

const ALTURA = FOTO.altura + 2 * RESPIRO;
/** Quanto a linha desce reta antes de virar para a arma. */
const HASTE = 20;

/** Os nomes que cabem em sessenta pixels; o leitor de tela recebe o inteiro. */
const NOME_CURTO: Record<SlotId, string> = {
  sight: 'Mira',
  muzzle: 'Boca',
  barrel: 'Cano',
  underbarrel: 'Inferior',
  magazine: 'Carreg.',
  ammo: 'Munição',
  ergonomics: 'Ergon.',
  opticAccessory: 'Óptico',
  leftRail: 'Esq.',
  rightRail: 'Dir.',
};

/** Na caixa larga cabe quase tudo; só estes quatro passavam da borda. */
const NOME_LARGO: Partial<Record<SlotId, string>> = {
  underbarrel: 'Acop. inferior',
  opticAccessory: 'Acess. óptico',
  leftRail: 'Acess. esquerdo',
  rightRail: 'Acess. direito',
};

export function PalcoDaArma({
  weapon,
  slots,
  pecas,
  aberto,
  onAbrir,
  compact = false,
}: {
  weapon: Weapon;
  slots: SlotId[];
  /** A peça montada em cada slot; ausente quando ele está vazio. */
  pecas: Partial<Record<SlotId, Attachment>>;
  aberto: SlotId | null;
  onAbrir: (slot: SlotId) => void;
  compact?: boolean;
}) {
  const chave = slots.join();
  const { cima, baixo } = useMemo(() => chamadasDaArma(weapon, chave.split(',') as SlotId[]), [weapon, chave]);
  const [apontado, setApontado] = useState<SlotId | null>(null);
  const todas = [...cima.map((c) => ({ ...c, topo: true })), ...baixo.map((c) => ({ ...c, topo: false }))];

  const estado = (slot: SlotId) => (aberto === slot ? 'aberto' : apontado === slot ? 'apontado' : pecas[slot] ? 'cheio' : 'vazio');
  const fileira = (chamadas: Chamada[]) => (
    <div className="grid" style={{ gridTemplateColumns: `repeat(${chamadas.length}, minmax(0, 1fr))` }}>
      {chamadas.map(({ slot }) => (
        <Caixa
          key={slot}
          slot={slot}
          weapon={weapon}
          peca={pecas[slot] ?? null}
          estado={estado(slot)}
          onAbrir={() => onAbrir(slot)}
          onApontar={(sim) => setApontado(sim ? slot : null)}
        />
      ))}
    </div>
  );

  return (
    <div className={`@container mx-auto w-full ${compact ? 'max-w-[620px]' : 'max-w-[1100px]'}`}>
      {fileira(cima)}

      <div className="relative" style={{ aspectRatio: `${FOTO.largura} / ${ALTURA}` }}>
        <div className="absolute inset-x-0" style={{ top: `${(RESPIRO / ALTURA) * 100}%`, bottom: `${(RESPIRO / ALTURA) * 100}%` }}>
          <WeaponPreview key={weapon.id} weapon={weapon} className="surge-seco h-full w-full" proporcao="auto" />
        </div>

        <svg aria-hidden viewBox={`0 0 ${FOTO.largura} ${ALTURA}`} className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" fill="none">
          {todas.map(({ slot, x, y, saida, topo }) => {
            const inicio = topo ? 0 : ALTURA;
            const traco = `M${saida} ${inicio} V${topo ? HASTE : ALTURA - HASTE} L${x} ${y}`;
            return (
              <g key={`${weapon.id}-${slot}`} className="chamada-linha" data-estado={estado(slot)}>
                {/* O contorno escuro separa a linha da arma clara e da escura. */}
                <path d={traco} pathLength={1} className="chamada-linha__fundo" vectorEffect="non-scaling-stroke" />
                <path d={traco} pathLength={1} className="chamada-linha__traco" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </svg>

        {todas.map(({ slot, x, y }) => (
          // O botão de verdade é a caixa: o ponto é um atalho para o ponteiro.
          <span
            key={slot}
            aria-hidden
            className="chamada-ponto"
            data-estado={estado(slot)}
            style={{ left: `${(x / FOTO.largura) * 100}%`, top: `${(y / ALTURA) * 100}%` }}
            onClick={() => onAbrir(slot)}
            onMouseEnter={() => setApontado(slot)}
            onMouseLeave={() => setApontado(null)}
          />
        ))}
      </div>

      {fileira(baixo)}
    </div>
  );
}

function Caixa({
  slot,
  weapon,
  peca,
  estado,
  onAbrir,
  onApontar,
}: {
  slot: SlotId;
  weapon: Weapon;
  peca: Attachment | null;
  estado: 'aberto' | 'apontado' | 'cheio' | 'vazio';
  onAbrir: () => void;
  onApontar: (sim: boolean) => void;
}) {
  const nome = SLOTS_BY_ID.get(slot)!.name;
  const nomeDaPeca = peca ? attachmentGameName(peca, weapon) : 'Vazio';
  const custo = peca ? attachmentCost(peca, weapon) : null;

  return (
    <div className="p-0.5 @xl:p-1">
      <button
        type="button"
        onClick={onAbrir}
        onMouseEnter={() => onApontar(true)}
        onMouseLeave={() => onApontar(false)}
        onFocus={() => onApontar(true)}
        onBlur={() => onApontar(false)}
        aria-expanded={estado === 'aberto'}
        aria-label={`${nome}: ${nomeDaPeca}${custo === null ? '' : `, ${custo} pontos`}`}
        data-estado={estado}
        className="chamada bevel-sm flex h-full w-full flex-col items-center gap-1 px-0.5 py-1.5 text-center @xl:grid @xl:grid-cols-[auto_minmax(0,1fr)] @xl:content-start @xl:gap-x-1.5 @xl:px-2 @xl:text-left"
      >
        <span className="label flex w-full items-baseline justify-center gap-1 @xl:col-span-2 @xl:justify-between">
          <span className="text-[10px] tracking-normal @xl:hidden">{NOME_CURTO[slot]}</span>
          <span className="hidden truncate text-[11px] tracking-[0.04em] @xl:inline">{NOME_LARGO[slot] ?? nome}</span>
          {custo !== null && (
            <span className="hidden font-mono text-[11px] @xl:inline" style={{ color: 'var(--accent)' }}>
              {custo}
            </span>
          )}
        </span>
        <AttachmentThumb attachment={peca} slot={slot} size={28} />
        <span
          className="line-clamp-3 w-full text-[10px] leading-tight @xl:text-[11px] @3xl:text-[12px]"
          style={{ color: peca ? 'var(--text)' : 'var(--text-dim)', overflowWrap: 'anywhere' }}
        >
          {nomeDaPeca}
        </span>
      </button>
    </div>
  );
}
