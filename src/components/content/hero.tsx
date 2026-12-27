import type { ReactNode } from 'react';
import { Photo } from './photo';

type Props = { title: string; photo: string; alt: string; children: ReactNode };

export function Hero({ title, photo, alt, children }: Props) {
  return (
    <section className="hero">
      <div className="hero-text">
        <h1>{title}</h1>
        <p className="lead">{children}</p>
      </div>
      <div className="hero-photo">
        <Photo name={photo} alt={alt} sizes="(max-width: 860px) 100vw, 50vw" first />
      </div>
    </section>
  );
}
