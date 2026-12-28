'use client';

import { Alert, Anchor, Button, Checkbox, Segmented, Slider, Table } from 'antd';
import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AppHeader } from '@/components/header';
import { SeasonTag } from '@/components/season-tag';
import { SiteFooter } from '@/components/site-footer';
import { WeaponPreview } from '@/components/weapon-preview';
import { budgetFor, CATEGORY_NAMES } from '@/data/classes';
import { WEAPONS_BY_ID } from '@/data/weapons';
import type { SlotId } from '@/data/types';
import { attachmentCost, EMPTY_LOADOUT, loadoutAttachments } from '@/lib/loadout';
import {
  caminhoDaMira, coneDeCadaTiro, danoDoTiro, emCm, faixas, intervaloDepoisDe, montar, quedaEmCm, soltarIncompativeis, tempoDeRetorno, tempoDeVoo,
  tempoParaMatar, tirosParaMatar, treinar, type MecanicaDaArma, type Postura, type Tabelas,
} from '@/lib/mecanicas';
import type { Quesito } from '@/lib/mecanicas-dados';
import { useDesktop } from '@/lib/media';
import { EXTRAS, GRUPOS_DE_METRICA, METRICAS, mudancas, numero, type Metrica } from '@/lib/metricas';
import { BUILDER_PATH, decodeLoadout, encodeLoadout, LOADOUT_PARAM } from '@/lib/share';
import { Alvo, COR_DA_PARTE, DanoNoCorpo } from './alvo';
import { BOM, RUIM, Destaque, Entenda, ESTILO_DO_SLIDER, Forte, Secao } from './blocos';
import { FaixasDeDano } from './faixas-de-dano';
import { BarrasDeTempo, ConesNoAlvo, LequeDoRecuo, LinhaPorTiro } from './graficos';
import { Efeitos, EditorDePecas } from './pecas';
import { Placar } from './placar';

/**
 * A ficha de uma arma: como ela se comporta, explicado para quem não lê tabela.
 *
 * Cada seção abre com uma pergunta e a resposta em uma frase, escrita com os
 * números da montagem na tela; o desenho vem depois, e a explicação longa fica
 * fechada. Uma distância e um tiro só valem para a página inteira, para dar
 * para ligar um desenho ao outro.
 */

type Montagem = Partial<Record<SlotId, string>>;

interface Props {
  id: string;
  mecanica: MecanicaDaArma;
  tabelas: Tabelas;
  fabrica: Montagem;
  quesitos: Quesito[];
}

const SECOES = [
  { id: 'resumo', nome: 'Resumo' },
  { id: 'dano', nome: 'Dano' },
  { id: 'treino', nome: 'Alvo de treino' },
  { id: 'recuo', nome: 'Recuo' },
  { id: 'dispersao', nome: 'Dispersão' },
  { id: 'agilidade', nome: 'Agilidade' },
  { id: 'discricao', nome: 'Discrição' },
  { id: 'numeros', nome: 'Todos os números' },
];

const CONTROLES = [
  { value: 0, label: 'Sem puxar' },
  { value: 0.6, label: 'Puxando um pouco' },
  { value: 0.9, label: 'Mão firme' },
];

const MODO: Record<string, string> = { auto: 'Automático', rajada: 'Rajada', semi: 'Semiautomático', ferrolho: 'Ferrolho', bombeamento: 'Bombeamento' };

const tirosTexto = (n: number) => `${n} ${n === 1 ? 'tiro' : 'tiros'}`;

export function FichaDaArma(props: Props) {
  return (
    <Suspense fallback={<Conteudo {...props} inicial={props.fabrica} />}>
      <ComLink {...props} />
    </Suspense>
  );
}

/** A montagem que veio no link (`?l=`), do montador ou de quem compartilhou. */
function ComLink(props: Props) {
  const codigo = useSearchParams().get(LOADOUT_PARAM);
  const [inicial] = useState(() => {
    const lido = codigo ? decodeLoadout(codigo) : null;
    const daArma = lido?.weapon === props.id ? lido.attachments : lido?.sidearm === props.id ? lido.sidearmAttachments : null;
    return daArma ? soltarIncompativeis(props.mecanica, { ...props.fabrica, ...daArma }).montagem : props.fabrica;
  });
  return <Conteudo {...props} inicial={inicial} />;
}

function Conteudo({ id, mecanica, tabelas, fabrica, quesitos, inicial }: Props & { inicial: Montagem }) {
  const weapon = WEAPONS_BY_ID.get(id)!;
  const [montagem, setMontagem] = useState<Montagem>(inicial);
  const [aviso, setAviso] = useState<string | null>(null);
  const [apoiada, setApoiada] = useState(false);
  const longe = weapon.category === 'sniper' || weapon.category === 'dmr';
  const maximo = weapon.category === 'sniper' ? 200 : 100;
  const [distancia, setDistancia] = useState(longe ? 50 : weapon.category === 'shotgun' || weapon.category === 'pistol' ? 10 : 20);
  const [postura, setPostura] = useState<Postura>('mira');
  const [movendo, setMovendo] = useState(false);
  const [controle, setControle] = useState(0.6);
  const [semente, setSemente] = useState(7);
  const [tiroEscolhido, setTiro] = useState(10);
  const [soDiferentes, setSoDiferentes] = useState(false);

  const painel = useRef<HTMLElement>(null);
  const [painelNaTela, setPainelNaTela] = useState(false);
  useEffect(() => {
    if (!painel.current) return;
    const observador = new IntersectionObserver(([e]) => setPainelNaTela(e.isIntersecting));
    observador.observe(painel.current);
    return () => observador.disconnect();
  }, []);

  const base = useMemo(() => montar(mecanica, tabelas, Object.values(fabrica)), [mecanica, tabelas, fabrica]);
  const a = useMemo(() => montar(mecanica, tabelas, Object.values(montagem), { apoiada }), [mecanica, tabelas, montagem, apoiada]);
  const tiros = Math.min(a.pente, 40);
  const tiro = Math.min(tiroEscolhido, tiros);
  const alterada = JSON.stringify(Object.entries(montagem).sort()) !== JSON.stringify(Object.entries(fabrica).sort()) || a.apoiada;

  const lista = useMemo(() => faixas(a), [a]);
  const dano = danoDoTiro(a, distancia);
  const paraMatar = tirosParaMatar(dano);
  const aqui = lista.find((f) => f.ate === null || distancia <= f.ate)!;

  const caminho = useMemo(() => caminhoDaMira(a, postura, tiros), [a, postura, tiros]);
  const caminhoBase = useMemo(() => caminhoDaMira(base, postura, tiros), [base, postura, tiros]);
  const cones = useMemo(() => coneDeCadaTiro(a, postura, movendo, tiros), [a, postura, movendo, tiros]);
  const conesBase = useMemo(() => coneDeCadaTiro(base, postura, movendo, tiros), [base, postura, movendo, tiros]);
  const treino = useMemo(() => treinar(a, { postura, movendo, distancia, controle, tiros, semente }), [a, postura, movendo, distancia, controle, tiros, semente]);
  // Uma rodada é sorte; a média de quarenta é o que a arma entrega.
  const media = useMemo(() => {
    const rodadas = Array.from({ length: 40 }, (_, i) => treinar(a, { postura, movendo, distancia, controle, tiros, semente: 1000 + i }));
    const matou = rodadas.filter((r) => r.matouNoTiro !== null);
    return {
      acerto: rodadas.reduce((t, r) => t + r.acertos / r.disparados, 0) / rodadas.length,
      matou: matou.length / rodadas.length,
      tempo: matou.length ? matou.reduce((t, r) => t + tempoParaMatar(a, r.matouNoTiro!), 0) / matou.length : null,
    };
  }, [a, postura, movendo, distancia, controle, tiros]);

  /*
    A rajada no alvo na cadência da arma: 900 RPM soa diferente de 600, e é aqui
    que se vê. Arma lenta é acelerada para caber em dois segundos e meio.
  */
  const desktop = useDesktop();
  const semMovimento = useReducedMotion() ?? false;
  const [disparando, setDisparando] = useState(false);
  const tempos = useMemo(() => {
    const reais = Array.from({ length: tiros }, (_, i) => tempoParaMatar(a, i + 1));
    const escala = Math.min(1, 2500 / Math.max(1, reais[tiros - 1]));
    return reais.map((t) => Math.round(t * escala));
  }, [a, tiros]);
  useEffect(() => {
    if (!disparando) return;
    const fim = setTimeout(() => setDisparando(false), tempos[tempos.length - 1] + 400);
    return () => clearTimeout(fim);
  }, [disparando, semente, tempos]);
  /*
    Rolagem quadro a quadro, e não a `smooth` do navegador: a barra de seções
    traz o item ativo para a vista enquanto a página passa, e isso cortava a
    rolagem nativa no meio do caminho.
  */
  function irParaAsPecas() {
    if (!painel.current) return;
    const destino = window.scrollY + painel.current.getBoundingClientRect().top - (desktop ? 104 : 142);
    if (semMovimento) window.scrollTo(0, destino);
    else animate(window.scrollY, destino, { duration: 0.7, ease: [0.22, 1, 0.36, 1], onUpdate: (y) => window.scrollTo(0, y) });
  }
  function atirar() {
    setSemente((v) => v + 1);
    setTiro(tiros);
    setDisparando(!semMovimento);
  }

  const pecas = loadoutAttachments(montagem, weapon);
  const pontos = pecas.reduce((t, p) => t + attachmentCost(p, weapon), 0);
  const total = mudancas(base, a);
  const principal = weapon.category !== 'pistol';
  const link = `${BUILDER_PATH}?${LOADOUT_PARAM}=${encodeLoadout(principal ? { ...EMPTY_LOADOUT, weapon: id, attachments: montagem } : { ...EMPTY_LOADOUT, sidearm: id, sidearmAttachments: montagem })}`;

  function mudar(nova: Montagem, texto: string | null) {
    setMontagem(nova);
    setAviso(texto);
  }

  const g = a.recuo[postura];
  const fim = caminho[tiro - 1];
  const intervalo = intervaloDepoisDe(a, 1) * 1000;
  const primeira = lista[0];
  const segunda = lista[1];
  const cobre = cones[tiro - 1];
  const seguidos = a.modo !== 'ferrolho' && a.modo !== 'bombeamento';

  return (
    <div className="min-h-dvh">
      <AppHeader subtitle={`${weapon.name}, por dentro`} />
      <main className="mx-auto max-w-[1600px] px-3 py-3">
        {/* Grudada sob o cabeçalho: marca onde a leitura está e leva a qualquer parte. */}
        <div
          className="sticky top-[86px] z-20 -mx-3 mb-3 flex items-center gap-3 border-b px-3 backdrop-blur lg:top-[45px]"
          style={{ background: 'color-mix(in oklab, var(--bg) 90%, transparent)', borderColor: 'var(--border-soft)' }}
        >
          <Button type="text" href="/armas/" className="touch shrink-0 px-2" style={{ color: 'var(--text-soft)' }}>← Todas</Button>
          <Anchor
            direction="horizontal"
            affix={false}
            replace
            targetOffset={desktop ? 100 : 138}
            className="min-w-0 flex-1"
            items={SECOES.map((secao) => ({ key: secao.id, href: `#${secao.id}`, title: secao.nome }))}
          />
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(330px,390px)] [&>*]:min-w-0">
          <div className="space-y-3">
            {/* ------------------------------------------------ Resumo */}
            <section id="resumo" className="card bevel scroll-mt-[146px] lg:scroll-mt-[108px] p-3 sm:p-4">
              <div className="grid items-center gap-3 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
                <div>
                  <div className="flex items-start gap-2">
                    <h2 className="font-display text-4xl leading-none font-bold sm:text-5xl">{weapon.name}</h2>
                    <SeasonTag season={weapon.season} />
                  </div>
                  <p className="mt-1 text-[13px]" style={{ color: 'var(--text-dim)' }}>{CATEGORY_NAMES[weapon.category]}</p>
                  <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>{weapon.summary}</p>
                </div>
                <WeaponPreview weapon={weapon} className="w-full" />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Destaque rotulo="Mata de perto em" valor={tirosTexto(primeira.tiros)} nota={primeira.tiros === 1 ? 'no peito' : `${numero(primeira.ttk)} ms, no peito`} />
                <Destaque rotulo="Cadência" valor={`${numero(a.rpm)}`} nota={`tiros por minuto, ${MODO[a.modo].toLowerCase()}`} />
                <Destaque rotulo="Carregador" valor={`${a.pente}`} nota={a.recarga ? (mecanica.recargaPorCartucho ? `${numero(a.recarga, 1)} s por cartucho` : `recarrega em ${numero(a.recarga, 1)} s`) : undefined} />
                <Destaque rotulo="Mira pronta em" valor={`${numero(a.tempoMira)} ms`} nota={`da corrida ao tiro, ${numero(a.corrida)} ms`} />
              </div>
              <h3 className="font-display mt-5 mb-2 text-lg font-semibold">Comparada às outras da categoria</h3>
              <Placar quesitos={quesitos} id={id} categoria={CATEGORY_NAMES[weapon.category]} />
              <p className="mt-3 text-[12px]" style={{ color: 'var(--text-dim)' }}>
                Cada risco é uma arma da categoria, com as peças de fábrica. O destacado é o desta arma; quanto mais à direita, melhor.
              </p>
            </section>

            {/* ------------------------------------------------ Dano */}
            <Secao
              id="dano"
              pergunta="Quantos tiros para matar?"
              resposta={
                segunda ? (
                  <>De perto, <Forte>{tirosTexto(primeira.tiros)}</Forte>. Depois de <Forte>{segunda.de} m</Forte> {segunda.tiros > primeira.tiros ? 'a bala perde força e passa a precisar de' : 'ela fica mais forte e precisa só de'} <Forte>{segunda.tiros}</Forte>. {segunda.tiros > primeira.tiros ? 'Brigue antes dessa distância quando puder.' : segunda.ate !== null ? `Esse ponto forte acaba em ${segunda.ate} m.` : ''}</>
                ) : (
                  <>Sempre <Forte>{tirosTexto(primeira.tiros)}</Forte>, em qualquer distância.</>
                )
              }
            >
              <FaixasDeDano faixas={lista} maximo={maximo} distancia={distancia} />
              <ControleDeDistancia valor={distancia} maximo={maximo} aoMudar={setDistancia} />
              <div className="mt-2 grid items-center gap-4 sm:grid-cols-2">
                <DanoNoCorpo dano={dano} cabeca={a.cabeca} membros={a.membros} />
                <div className="space-y-2 text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
                  <p className="text-base" style={{ color: 'var(--text)' }}>
                    A {distancia} m: <Forte>{tirosTexto(paraMatar)}</Forte> no peito{paraMatar > 1 && <>, em <Forte>{numero(tempoParaMatar(a, paraMatar))} ms</Forte></>}.
                  </p>
                  {paraMatar > 1 && (
                    <p>{aqui.cabecasParaPoupar ? <>Acertar <Forte>{aqui.cabecasParaPoupar === 1 ? 'um tiro' : `${aqui.cabecasParaPoupar} tiros`} na cabeça</Forte> economiza um tiro.</> : 'Aqui, tiro na cabeça não chega a economizar um tiro.'}</p>
                  )}
                  <p>{aqui.membrosQueCustam ? <>Se <Forte>{aqui.membrosQueCustam === 1 ? 'um tiro pegar' : `${aqui.membrosQueCustam} tiros pegarem`}</Forte> em braço, perna ou barriga, você precisa de mais um.</> : 'Mesmo pegando em braço, perna ou barriga, o número de tiros não muda.'}</p>
                  <p>A bala leva <Forte>{numero(tempoDeVoo(a, distancia) * 1000)} ms</Forte> para chegar e cai <Forte>{numero(quedaEmCm(a, distancia), quedaEmCm(a, distancia) < 10 ? 1 : 0)} cm</Forte>. Quem corre de lado sai do lugar nesse tempo: mire um pouco à frente.</p>
                </div>
              </div>
              <Entenda titulo="Como ler a régua">
                <p>Cada bloco é uma faixa de distância. O número grande é quantos tiros no peito matam ali; embaixo, o tempo do primeiro ao último tiro. A cor é mais forte onde a arma mata com menos tiros.</p>
                <p>A conta é para um inimigo com 100 de vida, acertando todos os tiros. Ela não soma o tempo da bala no ar nem o seu tempo de reação.{a.bagos > 1 ? ' Na escopeta, conta com todos os chumbos acertando, o que só acontece de muito perto.' : ''}</p>
              </Entenda>
            </Secao>

            {/* ------------------------------------------------ Treino */}
            <Secao
              id="treino"
              pergunta="Para onde vão as balas?"
              resposta={<>Gastando {tiros === a.pente ? 'o pente inteiro' : tirosTexto(tiros)} a {distancia} m {a.modo === 'auto' || a.modo === 'rajada' ? 'sem soltar o gatilho' : 'o mais rápido que ela permite'}, <Forte>{numero(media.acerto * 100)}%</Forte> dos {a.bagos > 1 ? 'chumbos' : 'tiros'} acertam o corpo em média. Mude os controles e veja o que faz diferença.</>}
            >
              <div className="grid gap-4 md:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
                <div>
                  <Alvo impactos={treino.impactos} mira={treino.mira} ateOTiro={tiro} distancia={distancia} disparo={disparando ? { rodada: semente, tempos } : null} />
                  <Legenda />
                </div>
                <div className="space-y-3">
                  <Controle nome="Como você atira"><Segmented block value={postura} onChange={(v) => setPostura(v as Postura)} options={[{ value: 'mira', label: 'Mirando' }, { value: 'quadril', label: 'Sem mirar' }]} /></Controle>
                  <Controle nome="Você está"><Segmented block value={movendo ? 'm' : 'p'} onChange={(v) => setMovendo(v === 'm')} options={[{ value: 'p', label: 'Parado' }, { value: 'm', label: 'Andando' }]} /></Controle>
                  <Controle nome="Puxando a mira para baixo"><Segmented block vertical value={controle} onChange={(v) => setControle(v as number)} options={CONTROLES} /></Controle>
                  {a.temApoio && <Controle nome="Bipé"><Segmented block value={apoiada ? 's' : 'n'} onChange={(v) => setApoiada(v === 's')} options={[{ value: 'n', label: 'Solto' }, { value: 's', label: 'Apoiado' }]} /></Controle>}
                  <Button type="primary" block onClick={atirar} className="bevel-sm touch font-semibold!">Atirar de novo</Button>
                </div>
              </div>
              <ControleDeDistancia valor={distancia} maximo={maximo} aoMudar={setDistancia} />
              {tiros > 1 && <ControleDoTiro tiro={tiro} tiros={tiros} aoMudar={setTiro} />}
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <Destaque rotulo="Acertam o corpo" valor={`${numero(media.acerto * 100)}%`} nota={`média de 40 rodadas de ${tirosTexto(tiros)}`} />
                <Destaque rotulo={tiros === a.pente ? 'Mata com um pente' : `Mata em ${tiros} tiros`} valor={`${numero(media.matou * 100)}%`} nota="das rodadas" />
                <Destaque rotulo="Tempo real para matar" valor={media.tempo === null ? 'não mata' : media.tempo < 1 ? 'no 1º tiro' : `${numero(media.tempo)} ms`} nota={`contando os erros; no papel, ${paraMatar === 1 ? '1 tiro' : `${numero(tempoParaMatar(a, paraMatar))} ms`}`} />
              </div>
              <Entenda titulo="Como o desenho é feito">
                <p>A linha é o caminho da mira. Cada ponto é uma bala: ela sai de onde a mira está naquele tiro e desvia um pouco ao acaso, dentro do cone de dispersão.</p>
                <p>É uma simulação com os números do jogo. O jogo não publica como a mira volta entre um tiro e outro; essa parte é um modelo ajustado por marcas de bala, e o resultado na partida pode variar um pouco.</p>
              </Entenda>
            </Secao>

            {/* ------------------------------------------------ Recuo */}
            <Secao
              id="recuo"
              pergunta="Quanto a mira foge?"
              resposta={
                seguidos && tiros > 1 ? (
                  <>Se você não puxar para baixo, no {tiro}º tiro a mira está <Forte>{numero(emCm(fim.y, distancia))} cm acima</Forte> de onde começou, a {distancia} m. Isso é recuo: <Forte>você controla</Forte> puxando a mira no sentido contrário.</>
                ) : (
                  <>Cada tiro joga a mira para cima, e ela volta antes do próximo. O recuo aqui pesa pouco: {numero(intervalo)} ms entre tiros dão tempo de mirar de novo.</>
                )
              }
            >
              <div className="grid items-center gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
                <LequeDoRecuo recuo={g} />
                <LinhaPorTiro
                  tiro={tiro}
                  unidade="Centímetros acima do ponto mirado."
                  descricao={`Subida da mira em centímetros a ${distancia} metros, tiro a tiro. No tiro ${tiro}, ${numero(emCm(fim.y, distancia))} centímetros.`}
                  marca={{ valor: 28, nome: 'altura de uma cabeça' }}
                  linhas={[
                    ...(alterada ? [{ nome: 'De fábrica', cor: 'var(--text-dim)', valores: caminhoBase.map((p) => emCm(p.y, distancia)), tracejada: true }] : []),
                    { nome: `Subida da mira, em cm a ${distancia} m`, cor: 'var(--accent)', valores: caminho.map((p) => emCm(p.y, distancia)) },
                  ]}
                />
              </div>
              {tiros > 1 && <ControleDoTiro tiro={tiro} tiros={tiros} aoMudar={setTiro} />}
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <Destaque rotulo="Cada tiro empurra" valor={`${numero(g.forca, 2)}°`} nota={`${numero(emCm(g.forca, distancia))} cm a ${distancia} m`} />
                <Destaque rotulo="A direção varia" valor={`±${numero(g.variacao)}°`} nota="essa parte não dá para decorar" />
                <Destaque rotulo="Soltou, a mira volta em" valor={`${numero(tempoDeRetorno(a, postura, Math.max(fim.y, g.forca)))} ms`} nota={`90% do caminho, depois ${tiro === 1 ? 'do 1º tiro' : `de ${tiro} tiros`}`} />
              </div>
              <Entenda titulo="O que fazer com isso">
                <p>A subida é sempre parecida, então dá para treinar: puxe a mira {Math.abs(g.direcao) < 1 ? 'para baixo' : `para baixo e um pouco para a ${g.direcao > 0 ? 'esquerda' : 'direita'}`}, na mesma velocidade em que ela sobe.</p>
                <p>A variação para os lados é sorteada a cada tiro. Contra ela, o que ajuda é atirar em rajadas curtas: a mira volta cada vez mais rápido quanto mais tempo passa desde o último tiro.</p>
                <p>Medimos em graus porque é assim que o jogo faz. No alvo, 1° vale {numero(emCm(1, distancia))} cm a {distancia} m, e o dobro disso ao dobro da distância.</p>
              </Entenda>
            </Secao>

            {/* ------------------------------------------------ Dispersão */}
            <Secao
              id="dispersao"
              pergunta="A bala vai onde eu miro?"
              resposta={<>Nem sempre. Cada bala cai num ponto ao acaso dentro de um círculo em volta da mira. Isso é dispersão: <Forte>não dá para controlar</Forte>, só diminuir, ficando parado, mirando e atirando em rajadas curtas.</>}
            >
              <ConesNoAlvo
                distancia={distancia}
                cones={[
                  { nome: 'Mirando, parado', graus: a.cone.mira[0], cor: 'var(--color-positive)' },
                  { nome: 'Mirando, andando', graus: a.cone.miraMovendo[0], cor: 'var(--accent-light)' },
                  { nome: 'Sem mirar, parado', graus: a.cone.quadril[0], cor: 'var(--color-negative)' },
                  { nome: 'Sem mirar, andando', graus: a.cone.quadrilMovendo[0], cor: 'var(--color-negative)' },
                ]}
              />
              <p className="mt-1.5 text-[12px]" style={{ color: 'var(--text-dim)' }}>Primeiro tiro a {distancia} m. O círculo cinza é o tamanho de uma cabeça; contorno tracejado é maior do que o quadro.</p>
              <ControleDeDistancia valor={distancia} maximo={maximo} aoMudar={setDistancia} />
              {tiros > 1 && (a.dispersao[postura].porTiro > 0.001 ? (
                <div className="mt-3">
                  <p className="mb-2 max-w-[68ch] text-sm leading-relaxed" style={{ color: 'var(--text-soft)' }}>
                    Segurando o gatilho {postura === 'mira' ? 'mirando' : 'sem mirar'} e {movendo ? 'andando' : 'parado'}, o círculo cresce: no {tiro}º tiro a bala pode cair a até <Forte>{numero(emCm(cobre, distancia))} cm</Forte> da mira.
                  </p>
                  <LinhaPorTiro
                    tiro={tiro}
                    unidade="Centímetros de raio."
                    descricao={`Raio do círculo em centímetros, tiro a tiro, a ${distancia} metros. No tiro ${tiro}, ${numero(emCm(cobre, distancia))}.`}
                    marca={{ valor: 14, nome: 'raio de uma cabeça' }}
                    linhas={[
                      ...(alterada ? [{ nome: 'De fábrica', cor: 'var(--text-dim)', valores: conesBase.map((v) => emCm(v, distancia)), tracejada: true }] : []),
                      { nome: `Raio do círculo, em cm a ${distancia} m`, cor: 'var(--season-info, var(--color-cyan-400))', valores: cones.map((v) => emCm(v, distancia)) },
                    ]}
                  />
                  <ControleDoTiro tiro={tiro} tiros={tiros} aoMudar={setTiro} />
                </div>
              ) : (
                <p className="mt-2 text-sm" style={{ color: 'var(--text-soft)' }}>{postura === 'mira' ? 'Mirando' : 'Sem mirar'}, atirar em sequência não abre o círculo desta arma.</p>
              ))}
              <Entenda titulo="Recuo ou dispersão: qual a diferença?">
                <p><Forte>Recuo</Forte> mexe a sua mira. Você vê acontecer e pode corrigir.</p>
                <p><Forte>Dispersão</Forte> mexe a bala, com a mira parada. Você não vê e não corrige; só escolhe peças e atitudes que deixam o círculo menor.</p>
                <p>Se os tiros sobem, falta controle de recuo. Se eles se espalham em volta do ponto certo, é dispersão: pare de andar ou solte o gatilho por um instante.</p>
              </Entenda>
            </Secao>

            {/* ------------------------------------------------ Agilidade */}
            <Secao
              id="agilidade"
              pergunta="Quão rápida ela é na mão?"
              resposta={<>Parou de correr, você já pode atirar em <Forte>{numero(a.corrida)} ms</Forte>; a mira fica pronta em <Forte>{numero(a.tempoMira)} ms</Forte>. Mirando, você anda a <Forte>{numero(a.movimentoMira * 100)}%</Forte> da velocidade normal.</>}
            >
              <BarrasDeTempo
                itens={(['tempoMira', 'corrida', 'saque', 'guardar'] as const).map((k) => ({ nome: METRICAS.find((x) => x.id === k)!.nome, explica: '', valor: a[k], fabrica: base[k], texto: `${numero(a[k])} ms` }))}
              />
              {a.recarga !== null && (
                <div className="mt-4">
                  <BarrasDeTempo
                    itens={[
                      { nome: mecanica.recargaPorCartucho ? 'Colocar um cartucho' : 'Recarregar', explica: mecanica.recargaPorCartucho ? '' : 'com bala na arma', valor: a.recarga * 1000, fabrica: base.recarga! * 1000, texto: `${numero(a.recarga, 2)} s` },
                      { nome: 'Recarregar vazia', explica: 'pente gasto até o fim', valor: a.recargaVazia === null ? null : a.recargaVazia * 1000, fabrica: base.recargaVazia === null ? null : base.recargaVazia * 1000, texto: a.recargaVazia === null ? '' : `${numero(a.recargaVazia, 2)} s` },
                    ]}
                  />
                </div>
              )}
              {alterada && <p className="mt-2 text-[12px]" style={{ color: 'var(--text-dim)' }}>O risco claro marca o tempo com as peças de fábrica.</p>}
            </Secao>

            {/* ------------------------------------------------ Discrição */}
            <Secao
              id="discricao"
              pergunta="Quem percebe quando eu atiro?"
              resposta={a.minimapa < 1 ? <>Ninguém pelo minimapa: com essa montagem o tiro <Forte>não aparece</Forte> nele.</> : <>Inimigos a até <Forte>{numero(a.minimapa)} m</Forte> veem você no minimapa quando atira{a.mundo < 1 ? ', mas o tiro não marca você na tela deles' : <>, e a até <Forte>{numero(a.mundo)} m</Forte> você fica marcado na tela deles</>}.</>}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <Destaque rotulo="No minimapa" valor={a.minimapa < 1 ? 'Não aparece' : `até ${numero(a.minimapa)} m`} nota={Math.abs(base.minimapa - a.minimapa) > 0.5 ? `de fábrica, ${numero(base.minimapa)} m` : 'supressor e munição subsônica diminuem'} cor={a.minimapa < base.minimapa - 0.5 ? BOM : undefined} />
                <Destaque rotulo="Na tela do inimigo" valor={a.mundo < 1 ? 'Não aparece' : `até ${numero(a.mundo)} m`} nota={Math.abs(base.mundo - a.mundo) > 0.5 ? `de fábrica, ${numero(base.mundo)} m` : undefined} cor={a.mundo < base.mundo - 0.5 ? BOM : undefined} />
              </div>
              {a.laserVisivel && <p className="mt-2 text-sm" style={{ color: RUIM }}>O laser montado é visível: ele entrega a sua posição mesmo sem atirar.</p>}
            </Secao>

            {/* ------------------------------------------------ Números */}
            <Secao id="numeros" pergunta="Todos os números" resposta={alterada ? 'A arma de fábrica ao lado da sua montagem. Verde ajuda, vermelho atrapalha.' : 'A arma de fábrica. Troque uma peça para ver o que muda.'}>
              {alterada && (
                <div className="touch flex items-center">
                  <Checkbox checked={soDiferentes} onChange={(e) => setSoDiferentes(e.target.checked)}>Mostrar só o que mudou</Checkbox>
                </div>
              )}
              {GRUPOS_DE_METRICA.map((grupo, ordem) => {
                const linhas = METRICAS.filter((m) => m.grupo === grupo.id && m.valor(a) !== null && (!soDiferentes || !alterada || total.some((t) => t.metrica.id === m.id)));
                if (!linhas.length) return null;
                return (
                  <div key={grupo.id} className="mt-3">
                    <h3 className="font-display text-lg font-semibold">{grupo.nome}</h3>
                    <Table<Metrica>
                      size="small"
                      rowKey="id"
                      pagination={false}
                      tableLayout="fixed"
                      showHeader={alterada && ordem === 0}
                      dataSource={linhas}
                      columns={[
                        {
                          title: '',
                          rowScope: 'row',
                          render: (_, m) => (
                            <>
                              <span className="font-medium" style={{ color: 'var(--text)' }}>{m.nome}</span>
                              <span className="block text-[12px] leading-snug font-normal" style={{ color: 'var(--text-dim)' }}>{m.explica}</span>
                            </>
                          ),
                        },
                        ...(alterada
                          ? [{
                              title: 'De fábrica',
                              align: 'right' as const,
                              width: 92,
                              render: (_: unknown, m: Metrica) => {
                                const b = m.valor(base);
                                return <span className="whitespace-nowrap tabular-nums" style={{ color: 'var(--text-dim)' }}>{b !== null && total.some((t) => t.metrica.id === m.id) ? m.texto(b) : ''}</span>;
                              },
                            }]
                          : []),
                        {
                          title: 'Agora',
                          align: 'right',
                          width: 104,
                          render: (_, m) => {
                            const texto = m.texto(m.valor(a)!);
                            const mudou = total.find((t) => t.metrica.id === m.id);
                            return <span key={texto} className="valor-vivo font-semibold whitespace-nowrap tabular-nums" style={{ color: mudou ? (mudou.melhora ? BOM : RUIM) : undefined }}>{texto}</span>;
                          },
                        },
                      ]}
                    />
                  </div>
                );
              })}
              {mecanica.versao && <p className="mt-4 text-[12px]" style={{ color: 'var(--text-dim)' }}>Lidos dos arquivos do jogo, versão {mecanica.versao}. A classe do soldado não entra na conta: a arma preferida de cada classe ganha um bônus à parte.</p>}
            </Secao>
          </div>

          {/* -------------------------------------------------- Montagem */}
          <aside ref={painel} id="pecas" className="scroll-mt-[146px] lg:sticky lg:top-[104px] lg:max-h-[calc(100dvh-116px)] lg:self-start lg:overflow-y-auto">
            <div className="card bevel p-3">
              <h2 className="font-display text-xl leading-tight font-semibold">Troque uma peça e veja mudar</h2>
              <p className="mt-0.5 mb-3 text-[13px] leading-snug" style={{ color: 'var(--text-soft)' }}>O efeito de cada opção é medido sobre a montagem de agora.</p>
              <AnimatePresence initial={false}>
                {alterada && (
                  <motion.div
                    key="resumo"
                    className="overflow-hidden"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: semMovimento ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="mb-3 border-b pb-3" style={{ borderColor: 'var(--border-soft)' }}>
                      <p className="mb-1.5 text-[13px] font-medium">Sua montagem contra a de fábrica</p>
                      <Efeitos lista={total} extras={a.extras.filter((e) => EXTRAS[e]?.bom)} />
                      <div className="mt-2 flex gap-2">
                        <Button type="primary" href={link} className="bevel-sm touch flex-1 font-semibold!">Levar para o montador</Button>
                        <Button onClick={() => { mudar(fabrica, null); setApoiada(false); }} className="bevel-sm touch">De fábrica</Button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {aviso && <Alert key={aviso} type="warning" showIcon title={aviso} className="surge bevel-sm mb-2" />}
              <EditorDePecas weapon={weapon} mecanica={mecanica} tabelas={tabelas} montagem={montagem} atual={a} pontos={pontos} saldo={budgetFor(weapon.category)} aoMudar={mudar} />
            </div>
          </aside>
        </div>
        <SiteFooter />
        {/* No celular as peças ficam depois da ficha; o atalho acompanha a rolagem. */}
        <div className="atalho fixed right-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-20 lg:hidden" data-oculto={painelNaTela} inert={painelNaTela}>
          <Button type="primary" onClick={irParaAsPecas} className="bevel-sm touch font-semibold!">Trocar peças</Button>
        </div>
      </main>
    </div>
  );
}

function Controle({ nome, children }: { nome: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={nome}>
      <p className="mb-1 text-[13px]" style={{ color: 'var(--text-soft)' }}>{nome}</p>
      {children}
    </div>
  );
}

function ControleDeDistancia({ valor, maximo, aoMudar }: { valor: number; maximo: number; aoMudar: (v: number) => void }) {
  return (
    <div className="mt-2 flex items-center gap-4">
      <span className="w-[92px] shrink-0 text-[13px]" style={{ color: 'var(--text-soft)' }}>Distância<span className="font-display block text-lg leading-tight font-semibold tabular-nums" style={{ color: 'var(--text)' }}>{valor} m</span></span>
      <Slider styles={ESTILO_DO_SLIDER} className="min-w-0 flex-1" min={5} max={maximo} step={5} value={valor} onChange={aoMudar} tooltip={{ open: false }} ariaLabelForHandle="Distância em metros" />
    </div>
  );
}

function ControleDoTiro({ tiro, tiros, aoMudar }: { tiro: number; tiros: number; aoMudar: (v: number) => void }) {
  return (
    <div className="flex items-center gap-4">
      <span className="w-[92px] shrink-0 text-[13px]" style={{ color: 'var(--text-soft)' }}>Até o tiro<span className="font-display block text-lg leading-tight font-semibold tabular-nums" style={{ color: 'var(--text)' }}>{tiro} de {tiros}</span></span>
      <Slider styles={ESTILO_DO_SLIDER} className="min-w-0 flex-1" min={1} max={tiros} value={tiro} onChange={aoMudar} tooltip={{ open: false }} ariaLabelForHandle="Número do tiro" />
    </div>
  );
}

function Legenda() {
  const itens = [['cabeca', 'Cabeça'], ['tronco', 'Peito'], ['membros', 'Braço, perna, barriga'], ['fora', 'Errou']] as const;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px]" style={{ color: 'var(--text-soft)' }}>
      {itens.map(([parte, nome]) => (
        <li key={parte} className="inline-flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COR_DA_PARTE[parte] }} />{nome}</li>
      ))}
    </ul>
  );
}
