'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Até onde um item desliza, em pixels. Mais longe que isso ele surge no lugar. */
const ALCANCE = 420;

/**
 * Lista que muda de ordem sem pular.
 *
 * Marque cada item com `data-mover="<id>"` e o contêiner com o ref devolvido.
 * Quando `ordem` muda, quem estava perto desliza até o lugar novo; quem vem de
 * longe, ou acabou de entrar, surge ali mesmo — deslizar a página inteira fazia
 * os cartões passarem uns por cima dos outros.
 *
 * Só o que está na tela se mexe, e com a Web Animations API: nada fica escrito
 * no estilo do item depois.
 */
export function useReordenar<T extends HTMLElement>(ordem: unknown): RefObject<T | null> {
  const ref = useRef<T>(null);
  const antes = useRef<Map<string, { x: number; y: number }> | null>(null);

  useLayoutEffect(() => {
    const itens = [...(ref.current?.querySelectorAll<HTMLElement>('[data-mover]') ?? [])];
    // Leituras todas primeiro, animações depois: intercalar refaria o layout a cada item.
    const agora = itens.map((el) => ({ el, id: el.dataset.mover!, caixa: el.getBoundingClientRect() }));
    const anterior = antes.current;
    antes.current = new Map(agora.map(({ id, caixa }) => [id, { x: caixa.left + window.scrollX, y: caixa.top + window.scrollY }]));
    if (!anterior || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    for (const { el, id, caixa } of agora) {
      if (caixa.bottom < 0 || caixa.top > window.innerHeight) continue;
      const de = anterior.get(id);
      const dx = de ? de.x - caixa.left - window.scrollX : 0;
      const dy = de ? de.y - caixa.top - window.scrollY : 0;
      if (de && Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      const perto = de && Math.hypot(dx, dy) <= ALCANCE;
      el.animate(
        perto
          ? [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }]
          : [{ opacity: 0, transform: `translateY(${dy < 0 ? -28 : 28}px)` }, { opacity: 1, transform: 'none' }],
        { duration: perto ? 380 : 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
  }, [ordem]);

  return ref;
}
