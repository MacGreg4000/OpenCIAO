import { Carte, Page } from '../components/ui';

export function BientotDisponible({ titre, lot }: { titre: string; lot: number }) {
  return (
    <Page titre={titre}>
      <Carte>
        <p className="text-[14px] text-gray-500">Cet écran arrive au lot {lot}.</p>
      </Carte>
    </Page>
  );
}
