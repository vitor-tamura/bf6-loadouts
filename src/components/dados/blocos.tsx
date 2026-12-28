'use client';

import { Collapse, Statistic } from 'antd';
import type { ReactNode } from 'react';

/**
 * Verde e vermelho para letra pequena.
 *
 * Puxados para a cor do texto: clareiam no tema escuro e escurecem no claro,
 * onde o verde puro sumia no fundo.
 */
export const BOM = 'color-mix(in oklab, var(--color-positive) 60%, var(--text))';
export const RUIM = 'color-mix(in oklab, var(--color-negative) 70%, var(--text))';

/** Trilho e pegador na cor da temporada: os do tema somem no fundo escuro. */
export const ESTILO_DO_SLIDER = { track: { background: 'var(--accent)' }, rail: { background: 'var(--border)' } };

/** Uma seção da ficha: a pergunta, a resposta em uma frase e o desenho. */
export function Secao({ id, pergunta, resposta, children }: { id: string; pergunta: string; resposta: ReactNode; children: ReactNode }) {
  return (
    // Quem anda é o cartão de dentro: a âncora mede a seção, e ela não pode sair do lugar.
    <section id={id} className="scroll-mt-[146px] lg:scroll-mt-[108px]" aria-labelledby={`${id}-titulo`}>
      <div className="card bevel surge-ao-rolar p-3 sm:p-4">
      <h2 id={`${id}-titulo`} className="font-display text-xl leading-tight font-semibold sm:text-2xl">
        {pergunta}
      </h2>
      <p className="mt-1 mb-3 max-w-[68ch] text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
        {resposta}
      </p>
      {children}
      </div>
    </section>
  );
}

/**
 * A explicação longa, fechada até alguém querer.
 *
 * `forceRender`: o texto vai no HTML mesmo fechado, para o buscador ler e para
 * a primeira abertura não esperar a montagem.
 */
export function Entenda({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <Collapse
      ghost
      className="mt-3 border-t"
      style={{ borderColor: 'var(--border-soft)' }}
      expandIcon={({ isActive }) => <Seta aberta={isActive} />}
      items={[
        {
          key: 'texto',
          forceRender: true,
          label: <span className="text-sm font-medium" style={{ color: 'var(--accent)' }}>{titulo}</span>,
          children: (
            <div className="max-w-[68ch] space-y-2 text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
              {children}
            </div>
          ),
        },
      ]}
    />
  );
}

/** A seta de todo accordion: gira em vez de trocar de desenho. */
export function Seta({ aberta = false }: { aberta?: boolean }) {
  return <span aria-hidden className="seta" data-aberta={aberta}>▸</span>;
}

export function Forte({ children }: { children: ReactNode }) {
  return <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{children}</strong>;
}

/**
 * Número grande com rótulo.
 *
 * A `key` é o próprio valor: quando ele muda, o número novo entra com um
 * deslize curto, e o olho acha o que mudou depois de trocar uma peça.
 */
export function Destaque({ rotulo, valor, nota, cor }: { rotulo: string; valor: string; nota?: string; cor?: string }) {
  return (
    <div className="bevel-sm px-3 py-2" style={{ background: 'var(--surface-raised)' }}>
      <Statistic
        title={rotulo}
        value={valor}
        formatter={() => <span key={valor} className="valor-vivo">{valor}</span>}
        styles={{
          header: { paddingBottom: 0 },
          title: { color: 'var(--text-soft)' },
          content: { color: cor ?? 'var(--text)', fontFamily: 'var(--font-display)', fontWeight: 600, lineHeight: 1.25 },
        }}
      />
      {nota && <p className="text-[12px] leading-snug" style={{ color: 'var(--text-dim)' }}>{nota}</p>}
    </div>
  );
}
