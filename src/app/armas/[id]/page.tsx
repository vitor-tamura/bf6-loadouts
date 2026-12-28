import type { Metadata } from 'next';
import { FichaDaArma } from '@/components/dados/ficha-da-arma';
import { CATEGORY_NAMES } from '@/data/classes';
import { WEAPONS, WEAPONS_BY_ID } from '@/data/weapons';
import { deFabrica, lerMecanica, lerTabelas, placar, temMecanica, todasAsMecanicas } from '@/lib/mecanicas-dados';

type Params = { params: Promise<{ id: string }> };

/** Uma página por arma, todas prontas no build. */
export const dynamicParams = false;
export const generateStaticParams = () => WEAPONS.filter((w) => temMecanica(w.id)).map((w) => ({ id: w.id }));

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const weapon = WEAPONS_BY_ID.get((await params).id)!;
  return {
    title: `${weapon.name}: dano, recuo e acessórios`,
    description: `Quantos tiros a ${weapon.name} precisa em cada distância, como é o recuo, onde as balas caem e o que cada acessório muda de verdade. ${CATEGORY_NAMES[weapon.category]} de Battlefield 6.`,
  };
}

export default async function Page({ params }: Params) {
  const { id } = await params;
  const weapon = WEAPONS_BY_ID.get(id)!;
  const mecanica = lerMecanica(id);
  const daCategoria = todasAsMecanicas().filter((x) => x.weapon.category === weapon.category);
  return <FichaDaArma key={id} id={id} mecanica={mecanica} tabelas={lerTabelas()} fabrica={deFabrica(weapon, mecanica)} quesitos={placar(daCategoria)} />;
}
