import { ATTACHMENTS_BY_ID, attachmentsForWeapon } from '@/data/attachments';
import type { Weapon } from '@/data/types';
import { attachmentGameName } from './loadout';

/** "Só encaixa com…", curto mesmo quando a lista é de trinta miras. */
export function textoDaExigencia(alternativas: string[], weapon: Weapon): string {
  const pecas = alternativas.flatMap((id) => ATTACHMENTS_BY_ID.get(id) ?? []);
  if (!pecas.length) return 'Precisa de outra peça';
  const slot = pecas[0].slot;
  if (pecas.length > 6) {
    const fora = (attachmentsForWeapon(weapon).get(slot) ?? []).filter((p) => !alternativas.includes(p.id));
    if (fora.length && fora.length <= 3) return `Não encaixa junto de ${fora.map((p) => attachmentGameName(p, weapon)).join(', ')}`;
    return slot === 'sight' ? 'Precisa de uma mira compatível: não encaixa com a que está montada' : 'Não encaixa com a peça montada';
  }
  const nomes = pecas.map((p) => attachmentGameName(p, weapon));
  return `Só encaixa com ${nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} ou ${nomes.at(-1)}` : nomes[0]}`;
}

/** O que dizer quando uma troca derruba outra peça; `null` quando nada saiu. */
export function avisoDeSaida(sairam: string[], weapon: Weapon): string | null {
  const nomes = sairam.flatMap((id) => ATTACHMENTS_BY_ID.get(id) ?? []).map((p) => attachmentGameName(p, weapon));
  if (!nomes.length) return null;
  return nomes.length > 1
    ? `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)} saíram: não encaixam com as outras peças.`
    : `${nomes[0]} saiu: não encaixa com as outras peças.`;
}
