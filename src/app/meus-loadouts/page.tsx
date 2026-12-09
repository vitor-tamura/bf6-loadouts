import type { Metadata } from 'next';
import { SavedLoadoutsScreen } from './saved-loadouts-screen';

export const metadata: Metadata = {
  title: 'Meus loadouts',
  description: 'Os loadouts que você salvou neste navegador: abra, renomeie, duplique ou exclua.',
  // A lista vive no navegador de quem visita; a página indexada seria sempre vazia.
  robots: { index: false },
};

export default function SavedLoadoutsPage() {
  return <SavedLoadoutsScreen />;
}
