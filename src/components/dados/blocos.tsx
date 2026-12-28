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
    <section id={id} className="card bevel scroll-mt-28 p-3 sm:p-4" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`} className="font-display text-xl leading-tight font-semibold sm:text-2xl">
        {pergunta}
      </h2>
      <p className="mt-1 mb-3 max-w-[68ch] text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
        {resposta}
      </p>
      {children}
    </section>
  );
}

/** A explicação longa, fechada até alguém querer. */
export function Entenda({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group mt-3 border-t pt-2" style={{ borderColor: 'var(--border-soft)' }}>
      <summary className="touch flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden" style={{ color: 'var(--accent)' }}>
        <span aria-hidden className="inline-block transition-transform group-open:rotate-90">▸</span>
        {titulo}
      </summary>
      <div className="max-w-[68ch] space-y-2 pb-1 text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
        {children}
      </div>
    </details>
  );
}

export function Forte({ children }: { children: ReactNode }) {
  return <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{children}</strong>;
}

/** Número grande com rótulo. */
export function Destaque({ rotulo, valor, nota, cor }: { rotulo: string; valor: string; nota?: string; cor?: string }) {
  return (
    <div className="bevel-sm px-3 py-2" style={{ background: 'var(--surface-raised)' }}>
      <p className="text-[12px]" style={{ color: 'var(--text-soft)' }}>{rotulo}</p>
      <p className="font-display text-2xl leading-tight font-semibold tabular-nums" style={{ color: cor ?? 'var(--text)' }}>{valor}</p>
      {nota && <p className="text-[12px] leading-snug" style={{ color: 'var(--text-dim)' }}>{nota}</p>}
    </div>
  );
}
