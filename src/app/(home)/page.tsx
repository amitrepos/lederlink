import { Photo } from '@/components/content/photo';
import { Carousel } from '@/components/home/carousel';
import { PANELS } from '@/components/home/panels';

export default function HomePage() {
  return (
    <main>
      <Carousel
        photos={PANELS.map(({ photo, alt }, index) => (
          <Photo
            key={photo}
            name={photo}
            alt={alt}
            sizes="(max-width: 860px) 100vw, 50vw"
            first={index === 0}
          />
        ))}
      />
    </main>
  );
}
