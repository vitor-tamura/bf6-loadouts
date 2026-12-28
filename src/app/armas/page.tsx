import type { Metadata } from 'next';
import { ListaDeDados, type LinhaDeDados } from '@/components/dados/lista-de-dados';
import { faixas } from '@/lib/mecanicas';
import { todasAsMecanicas } from '@/lib/mecanicas-dados';

export const metadata: Metadata = {
  title: 'Dados das armas',
  description: 'Todas as armas de Battlefield 6 lado a lado: quantos tiros para matar em cada distância, cadência, recarga e velocidade da bala.',
};

export default function Page() {
  const linhas: LinhaDeDados[] = todasAsMecanicas().map(({ weapon, fabrica, mecanica }) => ({
    id: weapon.id,
    faixas: faixas(fabrica),
    rpm: fabrica.rpm,
    pente: fabrica.pente,
    velocidade: fabrica.velocidade,
    recarga: fabrica.recarga,
    porCartucho: mecanica.recargaPorCartucho,
    recuo: fabrica.recuo.mira.forca,
    tempoMira: fabrica.tempoMira,
  }));
  return <ListaDeDados linhas={linhas} />;
}
