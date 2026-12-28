'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { create } from 'zustand';
import { WEAPONS_BY_ID } from '@/data/weapons';
import type { ClassId } from '@/data/types';
import { encodeLoadout, decodeLoadout, LOADOUT_PARAM } from '@/lib/share';
import { stripIncompatible, EMPTY_LOADOUT, type Loadout } from '@/lib/loadout';

interface LoadoutState {
  loadout: Loadout;
  /** Alterna entre montador e comparação com a arma de fábrica. */
  compareWithBase: boolean;
  /** A peça que saiu sozinha por não encaixar com as outras, por arma. */
  avisos: { principal: string | null; secundaria: string | null };

  setPlayerClass: (playerClass: ClassId) => void;
  setWeapon: (id: string | null) => void;
  /** Troca o conjunto inteiro de acessórios de uma das armas. */
  setAttachments: (alvo: 'principal' | 'secundaria', attachments: Loadout['attachments'], aviso: string | null) => void;
  setSidearm: (id: string | null) => void;
  setGadget: (trackPointer: 1 | 2, id: string | null) => void;
  setThrowable: (id: string | null) => void;
  toggleBaseComparison: () => void;
  clearAttachments: () => void;
  clearSidearmAttachments: () => void;
  loadLoadout: (loadout: Loadout) => void;
  resetLoadout: () => void;
}

export const useLoadout = create<LoadoutState>((set) => ({
  loadout: EMPTY_LOADOUT,
  compareWithBase: true,
  avisos: { principal: null, secundaria: null },

  setPlayerClass: (playerClass) =>
    set((s) => {
      const weapon = s.loadout.weapon ? WEAPONS_BY_ID.get(s.loadout.weapon) : null;
      // Trocar de classe mantém a arma: em BF6 qualquer classe usa qualquer
      // categoria, o que muda é o bônus da arma-assinatura.
      return { loadout: stripIncompatible({ ...s.loadout, playerClass, weapon: weapon?.id ?? null }) };
    }),

  setWeapon: (id) =>
    set((s) => ({
      avisos: { ...s.avisos, principal: null },
      // Acessórios do slot que a nova arma não tem simplesmente somem.
      loadout: stripIncompatible({ ...s.loadout, weapon: id }),
    })),

  setAttachments: (alvo, attachments, aviso) =>
    set((s) => ({
      loadout: { ...s.loadout, [alvo === 'principal' ? 'attachments' : 'sidearmAttachments']: attachments },
      avisos: { ...s.avisos, [alvo]: aviso },
    })),

  // Trocar de secundária limpa o que estava nela: os acessórios de uma pistola
  // não valem para outra, e mantê-los só produziria slots fantasma.
  setSidearm: (id) =>
    set((s) => ({ loadout: { ...s.loadout, sidearm: id, sidearmAttachments: {} }, avisos: { ...s.avisos, secundaria: null } })),

  setGadget: (trackPointer, id) =>
    set((s) => {
      const statKey = trackPointer === 1 ? 'gadget1' : 'gadget2';
      const otherSlot = trackPointer === 1 ? 'gadget2' : 'gadget1';
      // O mesmo gadget não pode ocupar os dois espaços.
      const clearOther = id && s.loadout[otherSlot] === id ? { [otherSlot]: null } : {};
      return { loadout: { ...s.loadout, [statKey]: id, ...clearOther } };
    }),

  setThrowable: (id) => set((s) => ({ loadout: { ...s.loadout, throwable: id } })),

  toggleBaseComparison: () => set((s) => ({ compareWithBase: !s.compareWithBase })),

  // Limpar devolve a arma de fábrica — e de fábrica ela vem com munição.
  clearAttachments: () =>
    set((s) => ({ loadout: stripIncompatible({ ...s.loadout, attachments: {} }), avisos: { ...s.avisos, principal: null } })),

  clearSidearmAttachments: () =>
    set((s) => ({ loadout: stripIncompatible({ ...s.loadout, sidearmAttachments: {} }), avisos: { ...s.avisos, secundaria: null } })),

  loadLoadout: (loadout) => set({ loadout: stripIncompatible(loadout) }),

  resetLoadout: () => set({ loadout: EMPTY_LOADOUT }),
}));

/**
 * Mantém o loadout e a URL em sincronia.
 *
 * A URL é a única memória da aplicação: recarregar a página não perde o
 * trabalho e compartilhar é copiar o endereço. Por isso não há localStorage —
 * seria uma segunda fonte de verdade para o mesmo dado.
 */
export function useUrlSync() {
  const params = useSearchParams();
  const code = params.get(LOADOUT_PARAM);
  const loadout = useLoadout((s) => s.loadout);
  const loadLoadout = useLoadout((s) => s.loadLoadout);

  /*
   * O último código que já entrou no montador.
   *
   * O loadout é um store global e sobrevive à navegação: quem sai do montador,
   * escolhe outra arma no catálogo e volta chega aqui com a montagem anterior
   * ainda na memória. Sem esta marca, o efeito de escrita gravava essa montagem
   * velha por cima do código recém-clicado e a arma nova nunca aparecia.
   */
  const applied = useRef<string | null>(null);

  useEffect(() => {
    if (!code || code === applied.current) return;
    const restored = decodeLoadout(code);
    if (!restored) return;
    applied.current = code;
    loadLoadout(restored);
  }, [code, loadLoadout]);

  useEffect(() => {
    if (!loadout.weapon) return;
    // Código da URL ainda por absorver: quem manda é ele, não o que está montado.
    if (code && code !== applied.current) return;

    const next = encodeLoadout(loadout);
    if (next === code) return;
    applied.current = next;

    const url = new URL(window.location.href);
    url.searchParams.set(LOADOUT_PARAM, next);
    window.history.replaceState(null, '', url);
  }, [loadout, code]);
}
