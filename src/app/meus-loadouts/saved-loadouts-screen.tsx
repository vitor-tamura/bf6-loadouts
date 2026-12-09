'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, App, Button, Card, Empty, Input, Modal, Skeleton, Tag, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { AppHeader } from '@/components/header';
import { SiteFooter } from '@/components/site-footer';
import { GAME_VERSION } from '@/data/build';
import { CLASSES } from '@/data/classes';
import { WEAPONS_BY_ID } from '@/data/weapons';
import {
  NAME_MAX_LENGTH,
  SAVE_ERROR_MESSAGES,
  decodeSaved,
  savedLoadoutHref,
  sortSaved,
  type SavedLoadout,
} from '@/lib/saved-loadouts';
import { useSavedLoadouts, useSavedLoadoutsSync } from '@/state/saved-loadouts';

/**
 * "Meus loadouts": o que foi salvo neste navegador.
 *
 * Abrir um salvo é abrir o link dele no montador — o montador continua tendo a
 * URL como única fonte, e o salvo é só um link com nome.
 */

const AVISOS = {
  indisponivel: {
    type: 'warning' as const,
    text: 'Este navegador não deixa o site guardar dados (aba anônima ou armazenamento bloqueado). Os loadouts não serão salvos.',
  },
  corrompido: {
    type: 'info' as const,
    text: 'Parte dos dados salvos estava ilegível e foi ignorada.',
  },
  'versao-nova': {
    type: 'warning' as const,
    text: 'Estes loadouts foram salvos por uma versão mais nova do site. Recarregue a página para poder editá-los.',
  },
};

const CLASS_NAMES = new Map(CLASSES.map((c) => [c.id, c.name]));

const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function describe(item: SavedLoadout) {
  const loadout = decodeSaved(item);
  const weapon = loadout?.weapon ? WEAPONS_BY_ID.get(loadout.weapon) : undefined;
  return {
    loadout,
    weapon,
    playerClass: loadout ? CLASS_NAMES.get(loadout.playerClass) : undefined,
    attachments: loadout ? Object.keys(loadout.attachments).length : 0,
  };
}

export function SavedLoadoutsScreen() {
  useSavedLoadoutsSync();
  const { message, modal } = App.useApp();
  const router = useRouter();

  const items = useSavedLoadouts((s) => s.items);
  const loaded = useSavedLoadouts((s) => s.loaded);
  const readOnly = useSavedLoadouts((s) => s.readOnly);
  const aviso = useSavedLoadouts((s) => s.aviso);
  const rename = useSavedLoadouts((s) => s.rename);
  const duplicate = useSavedLoadouts((s) => s.duplicate);
  const remove = useSavedLoadouts((s) => s.remove);

  const sorted = useMemo(() => sortSaved(items), [items]);

  const [renaming, setRenaming] = useState<SavedLoadout | null>(null);
  const [newName, setNewName] = useState('');

  function abrir(item: SavedLoadout) {
    if (item.gameVersion && GAME_VERSION && item.gameVersion !== GAME_VERSION) {
      message.info(
        `Salvo na versão ${item.gameVersion}; o site está na ${GAME_VERSION}. Peças que saíram do jogo ficam de fora.`,
      );
    }
    router.push(savedLoadoutHref(item));
  }

  function duplicar(item: SavedLoadout) {
    const result = duplicate(item.id);
    if (result.ok) message.success(`Cópia criada: “${result.value.name}”.`);
    else message.error(SAVE_ERROR_MESSAGES[result.error]);
  }

  function pedirExclusao(item: SavedLoadout) {
    modal.confirm({
      title: `Excluir “${item.name}”?`,
      content: 'O loadout sai deste navegador e não dá para desfazer.',
      okText: 'Excluir',
      okButtonProps: { danger: true },
      cancelText: 'Cancelar',
      onOk: () => {
        const result = remove(item.id);
        if (result.ok) message.success('Loadout excluído.');
        else message.error(SAVE_ERROR_MESSAGES[result.error]);
      },
    });
  }

  function comecarRenomear(item: SavedLoadout) {
    setRenaming(item);
    setNewName(item.name);
  }

  function confirmarRenomear() {
    if (!renaming) return;
    const result = rename(renaming.id, newName);
    if (!result.ok) {
      message.error(SAVE_ERROR_MESSAGES[result.error]);
      return;
    }
    setRenaming(null);
    message.success('Nome atualizado.');
  }

  return (
    <div className="min-h-dvh">
      <AppHeader subtitle="Meus loadouts" />

      <main className="mx-auto max-w-[960px] px-3 py-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold">Meus loadouts</h2>
            <p className="text-sm" style={{ color: 'var(--text-soft)' }}>
              Guardados neste navegador. Em outro aparelho, use o link do Compartilhar.
            </p>
          </div>
          <Link href="/montar/">
            <Button type="primary" className="bevel-sm touch font-semibold" style={{ color: '#14170f' }}>
              Montar novo
            </Button>
          </Link>
        </div>

        {aviso && <Alert className="mb-4" type={AVISOS[aviso].type} showIcon message={AVISOS[aviso].text} />}

        {!loaded ? (
          <Skeleton active paragraph={{ rows: 4 }} />
        ) : sorted.length === 0 ? (
          <Card className="bevel">
            <Empty
              description={
                <span>
                  Nenhum loadout salvo ainda. No montador, use <strong>Salvar</strong> ao lado do Compartilhar.
                </span>
              }
            >
              <Link href="/montar/">
                <Button className="bevel-sm touch">Ir para o montador</Button>
              </Link>
            </Empty>
          </Card>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="Loadouts salvos">
            {sorted.map((item) => {
              const info = describe(item);
              const outdated = item.gameVersion && GAME_VERSION && item.gameVersion !== GAME_VERSION;
              return (
                <li key={item.id}>
                  <Card className="bevel h-full" styles={{ body: { padding: 14 } }}>
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <Typography.Text strong className="min-w-0 truncate text-base" title={item.name}>
                        {item.name}
                      </Typography.Text>
                      {item.gameVersion && (
                        <Tag color={outdated ? 'orange' : undefined} style={{ marginInlineEnd: 0 }}>
                          v{item.gameVersion}
                        </Tag>
                      )}
                    </div>

                    <p className="text-sm" style={{ color: 'var(--text-soft)' }}>
                      {info.weapon ? (
                        <>
                          {info.weapon.name}
                          {info.playerClass ? ` · classe ${info.playerClass}` : ''}
                          {` · ${info.attachments} acessório${info.attachments === 1 ? '' : 's'}`}
                        </>
                      ) : (
                        'A arma deste loadout não existe mais no jogo.'
                      )}
                    </p>
                    <p className="mb-3 text-[11px]" style={{ color: 'var(--text-dim)' }}>
                      Atualizado em {dateFormat.format(new Date(item.updatedAt))}
                    </p>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="primary"
                        size="small"
                        className="touch"
                        style={{ color: '#14170f' }}
                        onClick={() => abrir(item)}
                        disabled={!info.weapon}
                      >
                        Abrir
                      </Button>
                      <Button size="small" className="touch" onClick={() => comecarRenomear(item)} disabled={readOnly}>
                        Renomear
                      </Button>
                      <Button size="small" className="touch" onClick={() => duplicar(item)} disabled={readOnly}>
                        Duplicar
                      </Button>
                      <Button
                        size="small"
                        danger
                        className="touch"
                        onClick={() => pedirExclusao(item)}
                        disabled={readOnly}
                      >
                        Excluir
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}

        <SiteFooter />
      </main>

      <Modal
        open={renaming !== null}
        onCancel={() => setRenaming(null)}
        onOk={confirmarRenomear}
        okText="Salvar nome"
        cancelText="Cancelar"
        title={<span className="font-display text-lg font-semibold">Renomear loadout</span>}
        className="bevel"
        width={400}
        destroyOnHidden
      >
        <Input
          autoFocus
          aria-label="Novo nome"
          value={newName}
          maxLength={NAME_MAX_LENGTH}
          onChange={(e) => setNewName(e.target.value)}
          onPressEnter={confirmarRenomear}
        />
      </Modal>
    </div>
  );
}
