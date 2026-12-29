import { describe, expect, it } from 'vitest';
import { attachmentsForWeapon } from '../../src/data/attachments.ts';
import { WEAPONS_BY_ID } from '../../src/data/weapons.ts';
import {
  armasSoComTexto,
  ehModoDoMultiplayer,
  enderecoPresumido,
  juntarMontagens,
  lerPecas,
  linksDeMontagem,
  pecasDoTexto,
  promptDoTexto,
  recortarMontagens,
} from './montagens.mjs';

describe('linksDeMontagem', () => {
  it('casa o slug da página com a arma do arsenal', () => {
    const html = `
      <a href="/battlefield-6/best-loadouts/m16a4">Get all the best M16A4 builds</a>
      <a href="https://wzstats.gg/battlefield-6/best-loadouts/kord-6p67">KORD</a>
      <a href="/battlefield-6/best-loadouts/m16a4">de novo</a>
      <a href="/battlefield-6/best-loadouts/kar98k">arma de outro jogo</a>`;
    const links = linksDeMontagem(html);
    expect(links.get('m16a4')).toBe('https://wzstats.gg/battlefield-6/best-loadouts/m16a4');
    expect(links.get('kord-6p67')).toBe('https://wzstats.gg/battlefield-6/best-loadouts/kord-6p67');
    expect(links.size).toBe(2);
  });

  it('presume o endereço pelo id quando a página de meta não listou a arma', () => {
    expect(enderecoPresumido({ id: 'pp-19' })).toBe('https://wzstats.gg/battlefield-6/best-loadouts/pp-19');
  });
});

describe('recortarMontagens', () => {
  const pagina = [
    'Menu Warzone Battlefield 6 Language',
    'Best M16A4 Loadout for Battlefield 6 Battle Royale in Season 1 Barrel 20" HBAR Scope BAKER 3.00X',
    'Best M16A4 Loadout for Battlefield 6 Ranked in Season 1 Barrel 20" HBAR Ammunition POLYMER CASE',
    'Best M16A4 Loadout for Battlefield 6 Big Maps in Season 1 Barrel 20" HBAR Scope RO-M 1.75X',
    'Best M16A4 Loadout for Battlefield 6 Small Maps in Season 1 Underbarrel SLIM HANDSTOP Scope MINI FLEX 1.00X',
  ].join(' ');

  it('fica só com as montagens do multiplayer', () => {
    const montagens = recortarMontagens(pagina);
    expect(montagens.map((m) => m.modo)).toEqual(['Big Maps', 'Small Maps']);
    expect(montagens[0].texto).toContain('RO-M 1.75X');
    expect(montagens[0].texto).not.toContain('Small Maps');
    expect(montagens.map((m) => m.texto).join(' ')).not.toMatch(/POLYMER CASE|BAKER/);
  });

  it('sem cabeçalho não há como saber o modo, e nada sai', () => {
    expect(recortarMontagens('M16A4 Barrel 20" HBAR Scope BAKER 3.00X')).toEqual([]);
  });

  it('battle royale e ranqueado são REDSEC', () => {
    expect(ehModoDoMultiplayer('Battle Royale')).toBe(false);
    expect(ehModoDoMultiplayer('Ranked')).toBe(false);
    expect(ehModoDoMultiplayer('Big Maps')).toBe(true);
  });
});

describe('lerPecas', () => {
  const arma = WEAPONS_BY_ID.get('m16a4');
  const peca = (nome, slot, custo) =>
    `<li><div class="attachment-name">${nome}</div><div class="slot-name"> ${slot} <div class="diag-icon"></div> ${custo} </div></li><div>Level 26</div>`;
  const montagem = (modo, ...pecas) => `<h2>Best M16A4 Loadout for Battlefield 6 ${modo} in Season 1</h2>${pecas.join('')}`;

  it('casa cada peça com o catálogo, inclusive o acoplamento inferior', () => {
    const [grande, pequeno] = lerPecas(
      montagem('Battle Royale', peca('BAKER 3.00X', 'Scope', 10)) +
        montagem('Big Maps', peca('SLIM HANDSTOP', 'Underbarrel', 15), peca('HYBRID SUPPRESSOR [S]', 'Muzzle', 40), peca('RO-M 1.75X', 'Scope', 10)) +
        montagem('Small Maps', peca('5 MW GREEN', 'Top Accessory', 10), peca('30 RND', 'Magazine', 5)) +
        '<h2>Ranking of the M16A4 in Battlefield 6</h2>' + peca('FMJ', 'Ammunition', 5),
      arma,
    );
    expect(grande).toEqual({
      mapa: 'grande',
      pecas: { underbarrel: 'underbarrel-slim-handstop', muzzle: 'muzzle-hybrid-suppressor-s', sight: 'sight-ro-m-1-75x' },
      fora: [],
    });
    // O laser mora no trilho direito aqui, seja qual for o lado que a página disser.
    expect(pequeno.pecas.rightRail).toBe('rightRail-5-mw-green');
    // "30 RND" é o carregador comum, e não o rápido de mesma capacidade.
    const pente = attachmentsForWeapon(arma).get('magazine').find((p) => p.id === pequeno.pecas.magazine);
    expect(pente.magazineSize).toBe(30);
    expect(pente.originalName).not.toMatch(/fast/i);
    expect(pequeno.pecas.ammo).toBeUndefined();
  });

  it('peça desconhecida fica de fora, com o nome', () => {
    const [grande] = lerPecas(montagem('Big Maps', peca('CANO QUE NÃO EXISTE', 'Barrel', 15), peca('FMJ', 'Ammunition', 5)), arma);
    expect(grande.pecas.barrel).toBeUndefined();
    expect(grande.fora).toEqual(['CANO QUE NÃO EXISTE (Cano)']);
  });
});

describe('juntarMontagens', () => {
  const opcoes = [{ mapa: 'grande', pecas: { ammo: 'ammo-fmj' }, fora: [] }];
  const pagina = (date, pecas = opcoes) => new Map([['m16a4', { url: 'u', name: 'n', date, pecas }]]);

  it('mantém a arma que não abriu hoje e a data da montagem que não mudou', () => {
    const ontem = juntarMontagens({ ef88: { url: 'x', nome: 'y', opcoes, lidaEm: '2026-01-01' } }, pagina('2026-01-02'));
    expect(Object.keys(ontem)).toEqual(['ef88', 'm16a4']);
    expect(juntarMontagens(ontem, pagina('2026-01-03'))).toEqual(ontem);
    expect(juntarMontagens(ontem, pagina('2026-01-03', [])).m16a4).toEqual(ontem.m16a4);
  });
});

describe('arma que só tem texto', () => {
  const arma = WEAPONS_BY_ID.get('m16a4');
  const builds = [{ weapon: 'm16a4', advice: 'Supressor longo e mira de 1,75x.', source: 'https://exemplo.com/m16a4' }];

  it('entra na lista só enquanto não há página, e volta depois de duas semanas', () => {
    const deTexto = { url: 'u', nome: 'n', opcoes: [], doTexto: true, lidaEm: '2026-01-01' };
    const quem = (montagens, hoje) => armasSoComTexto([arma], builds, montagens, hoje).map((item) => item.arma.id);
    expect(quem({}, '2026-01-02')).toEqual(['m16a4']);
    expect(quem({ m16a4: deTexto }, '2026-01-10')).toEqual([]);
    expect(quem({ m16a4: deTexto }, '2026-01-15')).toEqual(['m16a4']);
    expect(quem({ m16a4: { ...deTexto, doTexto: undefined } }, '2026-03-01')).toEqual([]);
    expect(armasSoComTexto([arma], [{ ...builds[0], source: null }], {}, '2026-01-02')).toEqual([]);
  });

  it('a página, quando sai, toma o lugar do texto', () => {
    const opcoes = [{ mapa: 'grande', pecas: { ammo: 'ammo-fmj' }, fora: [] }];
    const antes = { m16a4: { url: 'u', nome: 'n', opcoes: [], doTexto: true, lidaEm: '2026-01-01' } };
    const depois = juntarMontagens(antes, new Map([['m16a4', { url: 'p', name: 'P', date: '2026-01-05', pecas: opcoes }]]));
    expect(depois.m16a4).toEqual({ url: 'p', nome: 'P', opcoes, lidaEm: '2026-01-05' });
  });

  it('põe a peça mais usada na frente no catálogo do pedido', () => {
    const ultima = attachmentsForWeapon(arma).get('sight').at(-1);
    const primeira = (montagens) => promptDoTexto(arma, 'texto', montagens).match(/- sight \(Mira\): ([^|]+) \|/)[1];
    expect(primeira({ x: { opcoes: [{ pecas: { sight: ultima.id } }] } })).not.toBe(primeira({}));
  });

  it('descarta nome inventado, e não chama duas peças de montagem', () => {
    const escolhas = { ammo: 'FMJ', underbarrel: 'Slim Handstop', sight: 'RO-M 1.75x', muzzle: 'Supressor que não existe' };
    expect(Object.keys(pecasDoTexto(arma, escolhas)).sort()).toEqual(['ammo', 'sight', 'underbarrel']);
    expect(pecasDoTexto(arma, { ammo: 'FMJ', sight: 'RO-M 1.75x' })).toBeNull();
    expect(pecasDoTexto(arma, undefined)).toBeNull();
  });
});
