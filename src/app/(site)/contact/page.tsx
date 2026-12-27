import type { Metadata } from 'next';
import Image from 'next/image';
import { loadConfig } from '@/config';
import { photoUrl } from '@/server/photos';

export const metadata: Metadata = {
  title: 'Contact us',
  description: 'Write to Lederlink by email or WhatsApp.',
};

const PLACES = ['Berlin', 'India', 'Southeast Asia', 'China'];

export default function ContactPage() {
  const { CONTACT_EMAIL, CONTACT_WHATSAPP } = loadConfig();
  const map = photoUrl('map.png');
  return (
    <div className="wrap stack">
      <h1 className="headline">Contact us</h1>
      <p className="lead">
        Tell us what you want to make, or ask us anything about our experience. Email or WhatsApp is
        the quickest way.
      </p>
      <p className="row">
        <a className="button" href={`mailto:${CONTACT_EMAIL}`}>
          Email: {CONTACT_EMAIL}
        </a>
        <a className="button outline" href={`https://wa.me/${CONTACT_WHATSAPP.replace(/\D/g, '')}`}>
          WhatsApp: {CONTACT_WHATSAPP}
        </a>
      </p>
      <section className={map ? 'map' : 'places'}>
        <h2 className={map ? 'screen-reader' : undefined}>Where we are</h2>
        {map && (
          <Image
            src={map}
            alt=""
            width={830}
            height={450}
            sizes="(max-width: 860px) 100vw, 830px"
          />
        )}
        <ul>
          {PLACES.map((place) => (
            <li key={place}>{place}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
