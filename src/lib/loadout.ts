import { ATTACHMENTS_BY_ID, attachmentsForWeapon, isCompatible } from '@/data/attachments';
import { WEAPONS_BY_ID } from '@/data/weapons';
import { GADGETS_BY_ID } from '@/data/gadgets';
import { CUSTO_DO_CANO_SINCRONIZADO, MUNICAO_DE_SERIE } from '@/data/analyzer-sync';
import nomesDoJogo from '@/data/nomes-do-jogo.json';
import type { Attachment, Weapon, ClassId, SlotId } from '@/data/types';

export interface Loadout {
  playerClass: ClassId;
  /** Arma principal — pode ser de qualquer categoria. */
  weapon: string | null;
  /** Um acessório por slot. */
  attachments: Partial<Record<SlotId, string>>;
  /** Secundária: pistola ou corpo a corpo. */
  sidearm: string | null;
  /**
   * Acessórios da secundária, no mesmo formato dos da principal.
   *
   * Ela tem orçamento próprio no jogo — os pontos gastos na pistola não saem
   * dos cem da arma principal —, então os dois conjuntos vivem lado a lado em
   * vez de compartilharem um mapa só.
   */
  sidearmAttachments: Partial<Record<SlotId, string>>;
  gadget1: string | null;
  gadget2: string | null;
  throwable: string | null;
}

export const EMPTY_LOADOUT: Loadout = {
  playerClass: 'assault',
  weapon: null,
  attachments: {},
  sidearm: null,
  sidearmAttachments: {},
  gadget1: null,
  gadget2: null,
  throwable: null,
};

/**
 * Munição que já vem na arma.
 *
 * O slot de munição nunca fica vazio no jogo: quem não escolhe nada está com a
 * de série — encamisada nas armas de projétil único, chumbo grosso nas
 * escopetas. Ela não altera número nenhum, porque as estatísticas da arma já
 * foram medidas com ela, mas ocupa pontos do orçamento como qualquer peça.
 */
/**
 * O nome em português da peça na arma em que ela está montada.
 *
 * Cano é nomeado pelo papel que cumpre, e o papel depende da arma — ver
 * `namePerWeapon` em `Attachment`. Usar `attachment.name` direto mostra o papel
 * mais comum da peça, que na arma errada é o nome errado.
 *
 * Custo e cano de fábrica são decididos por este nome. Na tela ele é o apoio: o
 * destaque é de `attachmentGameName`.
 */
export function attachmentName(attachment: Attachment, weapon: Weapon | null): string {
  return (weapon && attachment.namePerWeapon?.[weapon.id]) ?? attachment.name;
}

const NOMES_GERAIS: Record<string, string | undefined> = nomesDoJogo.geral;
const NOMES_POR_ARMA: Record<string, Record<string, string | undefined> | undefined> = nomesDoJogo.porArma;

/**
 * O nome da peça como o jogo o escreve: `11.5" Commando`, `30rnd Magazine`.
 *
 * É o nome em destaque em toda tela. O `originalName` do cadastro já é ele na
 * maioria das peças; `nomes-do-jogo.json` guarda só as diferenças, inclusive a
 * da peça que muda de nome conforme a arma — a `Cryogenic` do cadastro é a
 * `18" Cryogenic` na M16A4 e a `314mm Cryogenic` na AK-205.
 */
export function attachmentGameName(attachment: Attachment, weapon: Weapon | null): string {
  return (
    (weapon && NOMES_POR_ARMA[weapon.id]?.[attachment.id]) ??
    NOMES_GERAIS[attachment.id] ??
    attachment.originalName
  );
}

/** O nome em português, para ir embaixo do nome do jogo; `null` quando repetiria o de cima. */
export function attachmentSubtitle(attachment: Attachment, weapon: Weapon | null): string | null {
  const nome = attachmentName(attachment, weapon);
  return nome.toLowerCase() === attachmentGameName(attachment, weapon).toLowerCase() ? null : nome;
}

export function defaultAmmo(weapon: Weapon): string | null {
  if (!weapon.slots.includes('ammo')) return null;
  /*
   * Duas armas fogem da regra no jogo — a VSSM sai com Tungsten Match, a
   * GRT-CPS com ponta oca —, e quem diz isso é a sincronização com o Analyzer
   * (`MUNICAO_DE_SERIE`). A peça dela vem sem efeito, como toda de série.
   */
  const doJogo = MUNICAO_DE_SERIE[weapon.id];
  const peca = doJogo ? ATTACHMENTS_BY_ID.get(doJogo) : undefined;
  if (peca && isCompatible(peca, weapon)) return peca.id;
  return weapon.category === 'shotgun' ? 'ammo-buckshot' : 'ammo-fmj';
}

/**
 * Mira que já vem na arma.
 *
 * Toda arma sai de fábrica enxergando alguma coisa: a alça de ferro. Ela custa
 * cinco pontos na maioria e quinze nos sete rifles de precisão
 * (`sightPoints.iron` no Analyzer, que monta a alça quando nenhuma mira é
 * escolhida) — nesses ela é a variante da arma, `sight-iron-sights-<arma>`. A
 * UMG-40 traz alça própria, e nela vale a mira mais barata que a arma aceita.
 */
export function defaultSight(weapon: Weapon): string | null {
  if (!weapon.slots.includes('sight')) return null;

  for (const id of [`sight-iron-sights-${weapon.id}`, 'sight-iron-sights']) {
    const iron = ATTACHMENTS_BY_ID.get(id);
    if (iron && isCompatible(iron, weapon)) return iron.id;
  }

  // A lista de cada slot vem ordenada por custo, então a primeira é a mais barata.
  return attachmentsForWeapon(weapon).get('sight')?.[0]?.id ?? null;
}

/**
 * Quanto a peça custa na arma em que está montada.
 *
 * O preço do cano segue a categoria, e a categoria depende da arma — o mesmo
 * `20" Factory` é o Estendido da M16A4, por cinco pontos, e o Básico da M87A1,
 * por dez. Guardar um número só por peça deixava uma das duas errada, e é por
 * isso que o valor sai da tabela em vez do campo.
 *
 * A tabela foi lida em duas telas do jogo, e é a mesma nas duas. Peça que não
 * é cano não tem essa relatividade e responde pelo próprio `cost`.
 */
const CUSTO_DO_CANO: Record<string, number> = {
  'Cano Estendido': 5,
  // Os da VSSM, que já nascem com supressor: o de fábrica é o mais caro.
  'Cano com Supressor': 30,
  'Cano com Supressor ASM': 20,
  'Cano Básico': 10,
  'Cano Pesado': 10,
  'Cano Ext. Pesado': 10,
  'Cano Curto': 15,
  'Cano Leve': 20,
  'Cano Crio': 20,
  'Cano Curto Leve': 25,
  'Cano Estendido Leve': 25,
  /*
   * Os arquivos do jogo têm a palavra final. A sincronização com o Analyzer
   * (`analyzer-sync.ts`) só traz papel cujo custo lá difere deste — hoje a
   * tabela bate inteira, e a entrada fica vazia.
   */
  ...CUSTO_DO_CANO_SINCRONIZADO,
};

export function attachmentCost(attachment: Attachment, weapon: Weapon | null): number {
  if (attachment.slot !== 'barrel') return attachment.cost;
  return CUSTO_DO_CANO[attachmentName(attachment, weapon)] ?? attachment.cost;
}

/**
 * Cano que já vem na arma.
 *
 * Nenhuma arma sai de fábrica sem cano, e o que vem montado é sempre o Básico —
 * ele ocupa o slot e cobra os dez pontos de sempre, sem opção de tirar para
 * recuperá-los. É a mesma regra da munição e da mira.
 *
 * Onze armas têm dois canos disputando o papel de Básico, e a tela do jogo é o
 * único lugar que diz qual é o verdadeiro. O desempate aqui não altera conta
 * nenhuma: os candidatos têm modificadores e custo idênticos, então a escolha
 * muda o nome exibido e mais nada. Fica com o de nome mais óbvio, e é estável
 * entre execuções para o link compartilhado não mudar de sentido.
 */
export function defaultBarrel(weapon: Weapon): string | null {
  if (!weapon.slots.includes('barrel')) return null;

  // A VSSM não tem Básico: o de fábrica dela é o de supressor embutido.
  const basicos = (attachmentsForWeapon(weapon).get('barrel') ?? []).filter((cano) =>
    ['Cano Básico', 'Cano com Supressor'].includes(attachmentName(cano, weapon)),
  );
  if (basicos.length === 0) return null;

  const obvio = basicos.find((c) => /factory|standard|basic/i.test(c.originalName));
  return (obvio ?? basicos[0]).id;
}

/** Tudo que a arma já traz montada antes de qualquer escolha do jogador. */
export function factoryAttachments(weapon: Weapon): Partial<Record<SlotId, string>> {
  const montadas: Partial<Record<SlotId, string>> = {};
  const ammo = defaultAmmo(weapon);
  const sight = defaultSight(weapon);
  const barrel = defaultBarrel(weapon);
  if (ammo) montadas.ammo = ammo;
  if (sight) montadas.sight = sight;
  if (barrel) montadas.barrel = barrel;
  return montadas;
}

/** Lista de acessórios escolhidos, na ordem dos slots da arma. */
export function loadoutAttachments(
  chosen: Partial<Record<SlotId, string>>,
  weapon: Weapon | null,
): Attachment[] {
  if (!weapon) return [];
  const list: Attachment[] = [];
  for (const slot of weapon.slots) {
    const id = chosen[slot];
    if (!id) continue;
    const attachment = ATTACHMENTS_BY_ID.get(id);
    if (attachment && isCompatible(attachment, weapon)) list.push(attachment);
  }
  return list;
}

/**
 * Remove do loadout tudo que não faz sentido para a arma atual: acessórios de
 * slots que ela não possui ou incompatíveis com a categoria. Usado ao trocar de
 * arma e ao abrir um link compartilhado.
 */
export function stripIncompatible(loadout: Loadout): Loadout {
  const weapon = loadout.weapon ? WEAPONS_BY_ID.get(loadout.weapon) : null;
  const sidearm = loadout.sidearm ? WEAPONS_BY_ID.get(loadout.sidearm) : null;

  const attachments = keepValidAttachments(loadout.attachments, weapon ?? null);
  const sidearmAttachments = keepValidAttachments(loadout.sidearmAttachments, sidearm ?? null);

  const keepValidGadget = (id: string | null) => {
    if (!id) return null;
    const g = GADGETS_BY_ID.get(id);
    if (!g) return null;
    return g.playerClass === loadout.playerClass || g.playerClass === 'all' ? id : null;
  };

  return {
    ...loadout,
    attachments,
    sidearmAttachments,
    gadget1: keepValidGadget(loadout.gadget1),
    gadget2: keepValidGadget(loadout.gadget2),
  };
}

/** Só o que cabe nos slots daquela arma e é compatível com ela. */
function keepValidAttachments(
  chosen: Partial<Record<SlotId, string>>,
  weapon: Weapon | null,
): Partial<Record<SlotId, string>> {
  if (!weapon) return {};
  const kept: Partial<Record<SlotId, string>> = {};
  for (const slot of weapon.slots) {
    const id = chosen[slot];
    if (!id) continue;
    const attachment = ATTACHMENTS_BY_ID.get(id);
    if (attachment && attachment.slot === slot && isCompatible(attachment, weapon)) {
      kept[slot] = id;
      continue;
    }
    /*
     * A peça pode ter se dividido depois que o link foi gerado: quando o jogo
     * cobra outro preço numa arma, ela ganha a variante `<peça>-<arma>` e a
     * geral deixa de valer ali (`analyzer-sync.ts`). O link antigo continua
     * querendo dizer a mesma peça, e é a variante que a monta.
     */
    const variante = ATTACHMENTS_BY_ID.get(`${id}-${weapon.id}`);
    if (variante && variante.slot === slot && isCompatible(variante, weapon)) kept[slot] = variante.id;
  }

  // Trocar de arma, abrir um link antigo ou limpar a montagem não deixa slot de
  // fábrica vazio: mira e munição voltam para o que vem na arma.
  for (const [slot, id] of Object.entries(factoryAttachments(weapon)) as [SlotId, string][]) {
    if (!kept[slot]) kept[slot] = id;
  }

  return kept;
}

/** Nome curto do loadout, usado em título de página e no compartilhamento. */
export function loadoutName(loadout: Loadout): string {
  const weapon = loadout.weapon ? WEAPONS_BY_ID.get(loadout.weapon) : null;
  return weapon ? weapon.name : 'Novo loadout';
}
