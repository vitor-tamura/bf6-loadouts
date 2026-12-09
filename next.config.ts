import type { NextConfig } from 'next';
import { readFileSync } from 'node:fs';

/*
 * A versão do jogo que o catálogo descreve, lida uma vez aqui e não importada
 * no navegador: o catálogo tem mais de um mega, e quem precisa só da versão
 * (o "Meus loadouts" grava com qual versão cada loadout foi salvo) não deve
 * carregar o arquivo inteiro.
 */
const GAME_VERSION: string = JSON.parse(
  readFileSync(new URL('./public/data/catalog.current.json', import.meta.url), 'utf8'),
).gameVersion;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Congelada no build e embutida no bundle: servidor e navegador precisam ver a
  // mesma data, senão a etiqueta de temporada quebra a hidratação.
  env: { NEXT_PUBLIC_BUILD_DATE: new Date().toISOString(), NEXT_PUBLIC_GAME_VERSION: GAME_VERSION },
  /*
   * O `output: 'export'` saiu daqui.
   *
   * As telas continuam sendo geradas no build e servidas como arquivo — nada
   * mudou para quem só monta loadout, e o loadout inteiro segue vivendo na URL,
   * sem servidor guardando nada. O que passou a existir é uma única rota de
   * servidor, `/api/matchup`, que escreve a leitura do confronto com um modelo
   * de linguagem. Ela precisa rodar do lado de lá porque a chave do OpenRouter
   * não pode chegar ao navegador.
   *
   * O preço é este: o site deixou de ser hospedável em qualquer CDN. Se algum
   * dia essa portabilidade voltar a importar mais do que a leitura escrita,
   * basta devolver o `output: 'export'` — a comparação continua funcionando
   * pela análise por regras, que é o que responde quando a rota falha.
   */
  images: { unoptimized: true },
  trailingSlash: true,
  /*
   * As fontes do cartão de imagem são lidas do disco em tempo de execução, e o
   * rastreador não enxerga esse `readFile` — sem esta linha os arquivos ficam
   * fora do pacote e a rota só quebra depois de publicada.
   *
   * Vale o mesmo para o que a rota lê de `public/`: o ícone da marca d'água e
   * as fotos das armas em PNG. Arquivo de `public/` é servido pela borda, não
   * pela função — sem a menção explícita, nada garante que ele esteja no disco
   * dela quando o `readFile` procurar.
   */
  outputFileTracingIncludes: {
    '/api/loadout/imagem': ['./assets/**', './public/icon-192.png', './public/weapons/card/**'],
  },
};

export default nextConfig;
