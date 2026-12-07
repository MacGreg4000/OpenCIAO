import { useParams } from 'react-router';
import { AuthLayout } from './AuthLayout';

/**
 * Opened from an activation link or a site QR on a phone without the app.
 * Universal links / app links (lot 5/8) open the app directly when it is installed.
 */
export function Activer() {
  const { code } = useParams();
  return (
    <AuthLayout title="Activer l’app">
      <ol className="list-decimal space-y-3 pl-5 text-[15px]">
        <li>Installe l’app <b>Pointage chantier</b> (lien fourni par ton responsable).</li>
        <li>Ouvre-la et saisis ce code :</li>
      </ol>
      <p className="my-4 text-center font-mono text-3xl font-bold tracking-[0.3em]">{code}</p>
      <p className="text-center text-[13px] text-gray-500">Le code ne sert qu’une fois.</p>
    </AuthLayout>
  );
}

export function ChantierPublic() {
  return (
    <AuthLayout title="Pointage obligatoire">
      <p className="text-[15px]">Ouvre l’app <b>Pointage chantier</b> pour pointer ton arrivée ou ton départ sur ce chantier.</p>
    </AuthLayout>
  );
}
