'use client';

import { Button, Modal } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Hint } from '@/components/hint';
import { GotoIcon } from '@/components/icons/goto-icon';
import { RecommendPanel } from '@/components/recommend-panel';
import type { SlotId, Weapon } from '@/data/types';
import { DEFAULT_RANGE, idealLoadout, type LoadoutAdvice } from '@/lib/recommend';

/**
 * O botão da sugestão da comunidade.
 *
 * Um botão só: quem chega aqui quer a arma montada, não um formulário de
 * alcance. A montagem é a que a comunidade publica para a arma, lida peça por
 * peça (ver `src/lib/montagens-da-comunidade.ts`), e chega em menos de um
 * segundo. Só a arma recém-lançada, ainda sem página, espera um modelo escolher
 * as peças.
 *
 * Nada muda na arma até a resposta chegar. Antes a montagem local entrava no
 * clique e era trocada pela da comunidade logo depois: duas montagens em
 * sequência, sem dizer qual era qual. Agora a local só entra quando a da
 * comunidade não vem, com o aviso ao lado.
 *
 * O que fazer com a montagem é decisão de quem usa o componente: o montador
 * aplica nos slots, a comparação abre o montador com tudo pronto — e é por isso
 * que `opensBuilder` existe, para o botão avisar o destino com o ícone.
 *
 * Quem usa deve passar `key={weapon.id}`: trocar de arma remonta o componente,
 * apagando a leitura da arma anterior — e o pedido em voo é cancelado na saída,
 * senão uma resposta atrasada aplicaria a montagem de uma arma na outra.
 */

/** Segundos de espera a partir dos quais a tela explica a demora e oferece saída. */
const ESPERA_LONGA = 2;

export function RecommendButton({
  weapon,
  onLoadout,
  opensBuilder = false,
}: {
  weapon: Weapon;
  onLoadout: (attachments: Partial<Record<SlotId, string>>) => void;
  opensBuilder?: boolean;
}) {
  const [fetching, setFetching] = useState(false);
  // Quanto tempo a busca já levou. É o número que prova que a tela está viva.
  const [seconds, setSeconds] = useState(0);
  // Só depois do clique o botão fica destacado — antes ele é mais um na tela.
  const [used, setUsed] = useState(false);
  const [advice, setAdvice] = useState<LoadoutAdvice | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Qual das duas está na arma, quando a comunidade publica uma por tamanho de mapa.
  const [montada, setMontada] = useState<'principal' | 'alternativa'>('principal');
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  // O relógio da espera anda de segundo em segundo, e só enquanto há espera.
  useEffect(() => {
    if (!fetching) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [fetching]);

  /** Desistir da busca. A arma fica como estava. */
  function cancel() {
    controllerRef.current?.abort();
    setFetching(false);
    setFailure('Busca cancelada. A arma ficou como estava.');
  }

  async function suggest() {
    // Segundo clique na mesma arma: monta de novo, sem outra busca. Quem mexeu
    // nas peças e clicou quer a sugestão de volta.
    if (advice) {
      setMontada('principal');
      onLoadout(advice.attachments);
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setFailure(null);
    setSeconds(0);
    setFetching(true);

    try {
      const response = await fetch(`/api/recommend/?weapon=${weapon.id}&range=${DEFAULT_RANGE}`, {
        signal: controller.signal,
      });

      if (!response.ok) {
        /*
         * O motivo da recusa sobe junto.
         *
         * A rota devolve `reason` no corpo — chave ausente, ambiente errado,
         * modelo fora do ar, resposta cortada. Sem isso a tela dizia sempre a
         * mesma frase, e "não veio agora" cobria desde falta de crédito até um
         * modelo que não existe: quem fosse consertar não tinha por onde
         * começar.
         */
        const body = (await response.json().catch(() => null)) as { reason?: string } | null;
        throw new Error(body?.reason ?? `HTTP ${response.status}`);
      }

      const data = (await response.json()) as LoadoutAdvice;
      onLoadout(data.attachments);
      setUsed(true);
      setMontada('principal');
      setAdvice(data);
    } catch (error) {
      // Cancelar não é falhar: quem cancelou já escreveu o próprio aviso.
      if ((error as { name?: string })?.name === 'AbortError') return;

      /*
       * A da comunidade não veio: entra a calculada pelas estatísticas da arma,
       * com o aviso de qual das duas ficou, e o botão vira convite a tentar de
       * novo. Aqui não há painel: não existe leitura para mostrar.
       */
      onLoadout(idealLoadout(weapon));
      const detail = error instanceof Error ? error.message : String(error);
      setFailure(
        `A busca na comunidade não veio agora. Ficou a montagem calculada pelas estatísticas desta arma. (${detail})`,
      );
    } finally {
      if (controllerRef.current === controller) setFetching(false);
    }
  }

  return (
    <div>
      <Hint
        label={
          opensBuilder
            ? `Sugestão da comunidade para a ${weapon.name} — abre o montador com ela pronta.`
            : `Sugestão da comunidade para a ${weapon.name}, peça por peça.`
        }
      >
        <Button
          size="small"
          type={used ? 'primary' : 'default'}
          loading={fetching}
          onClick={suggest}
          className="bevel-sm inline-flex items-center gap-1.5 text-xs"
        >
          {failure && !fetching ? 'Buscar de novo na comunidade' : 'Sugestão da comunidade'}
          {opensBuilder && !fetching && <GotoIcon />}
        </Button>
      </Hint>

      {/* Só a arma sem página passa daqui: quem espera precisa saber o que e até quando. */}
      {fetching && seconds >= ESPERA_LONGA && (
        <p className="surge mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--text-soft)' }}>
          <span aria-live="polite">
            Esta arma é nova e ainda não tem montagem publicada. Escolhendo as peças; leva até 20 segundos.
          </span>{' '}
          <span className="font-mono" style={{ color: 'var(--text-dim)' }}>
            {seconds}s
          </span>
          {' · '}
          <button
            type="button"
            onClick={cancel}
            className="underline underline-offset-2"
            style={{ color: 'var(--accent)' }}
          >
            cancelar
          </button>
        </p>
      )}

      {failure && !fetching && (
        <p className="mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--text-dim)' }}>
          {failure}
        </p>
      )}

      {advice && (
        <>
          {/* O painel não abre sozinho: ele cobriria a arma na hora em que ela acabou de ser montada. */}
          <div className="surge mt-2 text-[12px] leading-snug" style={{ color: 'var(--text-soft)' }}>
            <p aria-live="polite">
              {montada === 'principal' ? advice.reason : `Agora na arma: a montagem de ${advice.alternative?.label}.`}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {advice.alternative && (
                <Button
                  size="small"
                  className="bevel-sm text-xs"
                  onClick={() => {
                    const outra = montada === 'principal' ? 'alternativa' : 'principal';
                    setMontada(outra);
                    onLoadout(outra === 'principal' ? advice.attachments : advice.alternative!.attachments);
                  }}
                >
                  {montada === 'principal' ? `Montar a de ${advice.alternative.label}` : 'Voltar para a primeira'}
                </Button>
              )}
              <Button type="link" size="small" className="px-0! text-xs underline" onClick={() => setOpen(true)}>
                Ver peças e fonte
              </Button>
            </div>
          </div>

          <Modal
            open={open}
            onCancel={() => setOpen(false)}
            footer={null}
            title={
              <span className="font-display text-lg font-semibold">
                {weapon.name} — sugestão da comunidade
              </span>
            }
            className="bevel"
            width={520}
            styles={{ body: { maxHeight: '75dvh', overflowY: 'auto' } }}
          >
            <RecommendPanel
              weapon={weapon}
              advice={advice}
              onApply={(attachments) => {
                setMontada('alternativa');
                onLoadout(attachments);
                setOpen(false);
              }}
            />
          </Modal>
        </>
      )}
    </div>
  );
}
