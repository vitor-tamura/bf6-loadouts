'use client';

import { Tag } from 'antd';

/**
 * Chip de filtro.
 *
 * `Tag.CheckableTag` é o componente do antd para exatamente isto — filtro que
 * liga e desliga —, mas ele só conhece uma cor de seleção, e aqui cada classe
 * tem a sua. Daí o estilo continuar vindo por fora.
 */
export function Chip({
  active,
  onClick,
  color,
  count,
  children,
}: {
  active: boolean;
  onClick: () => void;
  color?: string;
  /** Quantas armas o filtro traz — some quando não há contagem a mostrar. */
  count?: number;
  children: React.ReactNode;
}) {
  const tint = color ?? 'var(--accent)';
  return (
    <Tag.CheckableTag
      checked={active}
      onChange={onClick}
      className="chip bevel-sm touch shrink-0 text-xs whitespace-nowrap"
      style={{
        background: active ? tint : 'var(--surface-raised)',
        color: active ? '#14170f' : 'var(--text-soft)',
        border: `1px solid ${active ? tint : 'var(--border)'}`,
        fontWeight: active ? 600 : 500,
        marginInlineEnd: 0,
      }}
    >
      {children}
      {count !== undefined && (
        <span
          className="ml-1.5 tabular-nums"
          // Opacidade em vez de cor fixa: o chip ativo tem fundo claro e o
          // inativo, escuro — a mesma cor não serviria aos dois.
          style={{ opacity: count === 0 ? 0.35 : 0.6 }}
        >
          {count}
        </span>
      )}
    </Tag.CheckableTag>
  );
}
