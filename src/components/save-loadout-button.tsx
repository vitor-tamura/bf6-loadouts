'use client';

import Link from 'next/link';
import { App, Button, Input, Modal, Typography } from 'antd';
import { useState } from 'react';
import { loadoutName, type Loadout } from '@/lib/loadout';
import { NAME_MAX_LENGTH, SAVE_ERROR_MESSAGES } from '@/lib/saved-loadouts';
import { useSavedLoadouts } from '@/state/saved-loadouts';

export const SAVED_LOADOUTS_PATH = '/meus-loadouts/';

function BookmarkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M6 3h12v18l-6-4.5L6 21z" />
    </svg>
  );
}

/**
 * "Salvar loadout", ao lado do Compartilhar.
 *
 * Pede só o nome, já preenchido com o da arma: quem quer salvar rápido aperta
 * Enter. O loadout salvo é o código do link (ver `src/lib/saved-loadouts.ts`).
 */
export function SaveLoadoutButton({ loadout, disabled }: { loadout: Loadout; disabled: boolean }) {
  const { message } = App.useApp();
  const save = useSavedLoadouts((s) => s.save);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  function abrir() {
    setName(loadoutName(loadout));
    setOpen(true);
  }

  function salvar() {
    const result = save(loadout, name);
    if (!result.ok) {
      message.error(SAVE_ERROR_MESSAGES[result.error]);
      return;
    }
    setOpen(false);
    message.success({
      content: (
        <span>
          Salvo como “{result.value.name}”.{' '}
          <Link href={SAVED_LOADOUTS_PATH} style={{ color: 'var(--accent)' }}>
            Ver meus loadouts
          </Link>
        </span>
      ),
    });
  }

  return (
    <>
      {/*
        No celular, só o ícone: o cabeçalho divide a linha com o título e o
        Compartilhar, e com a palavra inteira o título virava "ARSENA…".
      */}
      <Button
        onClick={abrir}
        disabled={disabled}
        aria-label="Salvar loadout"
        icon={<BookmarkIcon />}
        className="bevel-sm touch font-semibold"
      >
        <span className="hidden lg:inline">Salvar</span>
      </Button>

      <Modal
        open={open}
        onCancel={() => setOpen(false)}
        onOk={salvar}
        okText="Salvar"
        cancelText="Cancelar"
        title={<span className="font-display text-lg font-semibold">Salvar loadout</span>}
        className="bevel"
        width={400}
        destroyOnHidden
      >
        <Typography.Paragraph className="mb-3 text-sm" style={{ color: 'var(--text-soft)' }}>
          Fica guardado neste navegador, em{' '}
          <Link href={SAVED_LOADOUTS_PATH} style={{ color: 'var(--accent)' }}>
            Meus loadouts
          </Link>
          .
        </Typography.Paragraph>
        <Input
          autoFocus
          aria-label="Nome do loadout"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          onChange={(e) => setName(e.target.value)}
          onPressEnter={salvar}
          placeholder={loadoutName(loadout)}
        />
      </Modal>
    </>
  );
}
