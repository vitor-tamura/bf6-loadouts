'use client';

import { Collapse } from 'antd';
import { useMemo, useState } from 'react';
import { AttachmentThumb } from '@/components/attachment-thumb';
import { SLOTS } from '@/data/classes';
import { ATTACHMENTS_BY_ID, attachmentsForWeapon } from '@/data/attachments';
import type { Attachment, SlotId, Weapon } from '@/data/types';
import { attachmentCost, attachmentGameName } from '@/lib/loadout';
import { encaixar, faltaPara, montar, type ArmaMontada, type MecanicaDaArma, type Tabelas } from '@/lib/mecanicas';
import { avisoDeSaida, textoDaExigencia } from '@/lib/exigencias';
import { EXTRAS, mudancas, type Mudanca } from '@/lib/metricas';
import { BOM, RUIM, Seta } from './blocos';

type Montagem = Partial<Record<SlotId, string>>;

const OBRIGATORIOS: SlotId[] = ['sight', 'barrel', 'magazine', 'ammo'];

/** As etiquetas do que a peça muda: verde ajuda, vermelho custa. */
export function Efeitos({ lista, extras = [], limite }: { lista: Mudanca[]; extras?: string[]; limite?: number }) {
  if (!lista.length && !extras.length) return <p className="text-[12px]" style={{ color: 'var(--text-dim)' }}>Não muda nenhum número.</p>;
  const mostradas = limite ? lista.slice(0, limite) : lista;
  return (
    <ul className="flex flex-wrap gap-1">
      {mostradas.map((m) => {
        const cor = m.melhora ? BOM : RUIM;
        return (
          <li key={`${m.metrica.id}:${m.texto}`} className="surge px-1.5 py-0.5 text-[12px] leading-tight" style={{ background: `color-mix(in oklab, ${cor} 13%, transparent)`, color: 'var(--text-soft)' }}>
            <span className="sr-only">{m.melhora ? 'Melhora: ' : 'Piora: '}</span>
            {m.metrica.curto} <span className="font-semibold tabular-nums" style={{ color: cor }}>{m.texto}</span>
          </li>
        );
      })}
      {extras.filter((e) => EXTRAS[e]).map((e) => (
        <li key={e} className="px-1.5 py-0.5 text-[12px] leading-tight" style={{ background: 'var(--border-soft)', color: EXTRAS[e].bom ? BOM : 'var(--text-soft)' }}>{EXTRAS[e].nome}</li>
      ))}
    </ul>
  );
}

export function EditorDePecas({
  weapon, mecanica, tabelas, montagem, atual, pontos, saldo, aoMudar,
}: {
  weapon: Weapon;
  mecanica: MecanicaDaArma;
  tabelas: Tabelas;
  montagem: Montagem;
  atual: ArmaMontada;
  pontos: number;
  saldo: number;
  aoMudar: (nova: Montagem, aviso: string | null) => void;
}) {
  const [aberto, setAberto] = useState<SlotId | null>('muzzle');
  const porSlot = useMemo(() => attachmentsForWeapon(weapon), [weapon]);
  const slots = SLOTS.filter((s) => weapon.slots.includes(s.id) && porSlot.get(s.id)?.length);
  const passou = pontos > saldo;

  function trocar(slot: SlotId, peca: Attachment | null) {
    const { montagem: nova, sairam } = encaixar(mecanica, montagem, slot, peca?.id ?? null);
    aoMudar(nova, avisoDeSaida(sairam, weapon));
  }

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2 text-sm">
        <span style={{ color: 'var(--text-soft)' }}>Pontos usados</span>
        <span className="font-display text-xl font-semibold tabular-nums" style={{ color: passou ? RUIM : undefined }}><span key={pontos} className="valor-vivo">{pontos}</span> <span className="text-sm font-normal" style={{ color: 'var(--text-dim)' }}>de {saldo}</span></span>
      </div>
      {passou && <p className="mb-2 text-[13px]" style={{ color: RUIM }}>Passou {pontos - saldo} pontos. O jogo não deixa salvar assim.</p>}

      {/* `destroyOnHidden`: cada lista mede dezenas de peças contra a montagem, e só a aberta precisa da conta. */}
      <Collapse
        ghost
        accordion
        destroyOnHidden
        expandIconPlacement="end"
        expandIcon={({ isActive }) => <Seta aberta={isActive} />}
        activeKey={aberto ?? undefined}
        onChange={([k]) => setAberto((k as SlotId) ?? null)}
        items={slots.map((s) => {
          const peca = montagem[s.id] ? ATTACHMENTS_BY_ID.get(montagem[s.id]!) ?? null : null;
          return {
            key: s.id,
            className: 'linha-de-peca',
            label: (
              <span className="flex min-w-0 items-center gap-3">
                <AttachmentThumb attachment={peca} slot={s.id} size={38} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[12px]" style={{ color: 'var(--text-dim)' }}>{s.name}</span>
                  <span key={peca?.id ?? 'vazio'} className="valor-vivo block truncate text-sm font-medium">{peca ? attachmentGameName(peca, weapon) : 'Vazio'}</span>
                </span>
                {peca && <span className="shrink-0 text-[13px] tabular-nums" style={{ color: 'var(--text-dim)' }}>{attachmentCost(peca, weapon)} pts</span>}
              </span>
            ),
            children: (
              <>
                <p className="mb-2 text-[13px] leading-snug" style={{ color: 'var(--text-soft)' }}>{s.description}</p>
                <Opcoes slot={s.id} lista={porSlot.get(s.id)!} weapon={weapon} mecanica={mecanica} tabelas={tabelas} montagem={montagem} atual={atual} aoEscolher={(p) => trocar(s.id, p)} />
              </>
            ),
          };
        })}
      />
    </div>
  );
}

function Opcoes({ slot, lista, weapon, mecanica, tabelas, montagem, atual, aoEscolher }: {
  slot: SlotId;
  lista: Attachment[];
  weapon: Weapon;
  mecanica: MecanicaDaArma;
  tabelas: Tabelas;
  montagem: Montagem;
  atual: ArmaMontada;
  aoEscolher: (p: Attachment | null) => void;
}) {
  const escolhida = montagem[slot];
  const obrigatorio = OBRIGATORIOS.includes(slot);
  /*
    Cada opção é medida contra a montagem de agora. Só a peça do próprio slot
    troca: comparar já sem as que ela derrubaria misturaria o efeito das duas.
  */
  const opcoes = useMemo(() => {
    const efeito = (id: string | null) => {
      const ids = { ...montagem };
      if (id) ids[slot] = id;
      else delete ids[slot];
      return mudancas(atual, montar(mecanica, tabelas, Object.values(ids), { apoiada: atual.apoiada }));
    };
    return [
      ...(obrigatorio ? [] : [{ peca: null as Attachment | null, lista: efeito(null), falta: [] as string[][] }]),
      ...lista.map((peca) => ({ peca, lista: efeito(peca.id), falta: faltaPara(mecanica, peca.id, montagem) })),
    ];
  }, [montagem, slot, atual, mecanica, tabelas, lista, obrigatorio]);

  return (
    <ul className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
      {opcoes.map(({ peca, lista: efeito, falta }) => {
        const marcada = (peca?.id ?? undefined) === escolhida;
        const dados = peca ? mecanica.pecas[peca.id] : undefined;
        const bloqueada = falta.length > 0;
        return (
          <li key={peca?.id ?? 'vazio'}>
            <button
              type="button"
              aria-pressed={marcada}
              disabled={bloqueada}
              onClick={() => aoEscolher(peca)}
              className="tile bevel-sm w-full p-2 text-left disabled:cursor-not-allowed disabled:opacity-60"
              style={{ border: `1px solid ${marcada ? 'var(--accent)' : 'var(--border-soft)'}`, background: marcada ? 'color-mix(in oklab, var(--accent) 12%, var(--surface-raised))' : 'var(--surface-raised)' }}
            >
              <span className="mb-1 flex items-baseline justify-between gap-2">
                <span className="text-sm leading-tight font-medium">{peca ? attachmentGameName(peca, weapon) : 'Deixar vazio'}</span>
                {peca && <span className="shrink-0 text-[12px] tabular-nums" style={{ color: 'var(--text-soft)' }}>{attachmentCost(peca, weapon)} pts</span>}
              </span>
              {marcada ? (
                <span className="text-[12px]" style={{ color: 'var(--accent-light)' }}>Montada agora</span>
              ) : peca && !dados ? (
                <span className="text-[12px]" style={{ color: 'var(--text-dim)' }}>Efeito ainda não lido do jogo.</span>
              ) : (
                <Efeitos lista={efeito} extras={dados?.extras} />
              )}
              {dados?.apoiado && <span className="mt-1 block text-[12px]" style={{ color: 'var(--text-soft)' }}>Apoiado no chão ou na parede, corta muito mais o recuo.</span>}
              {dados?.laserVisivel && <span className="mt-1 block text-[12px]" style={{ color: 'var(--text-soft)' }}>O inimigo vê o feixe do laser.</span>}
              {dados?.defeito && <span className="mt-1 block text-[12px]" style={{ color: 'var(--text-soft)' }}><strong>Defeito do jogo:</strong> {dados.defeito}</span>}
              {falta.map((alternativas, i) => (
                <span key={i} className="mt-1 block text-[12px]" style={{ color: RUIM }}>{textoDaExigencia(alternativas, weapon)}.</span>
              ))}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
