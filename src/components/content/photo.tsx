import Image from 'next/image';
import { photoUrl } from '@/server/photos';

type Props = { name: string; alt: string; sizes: string; first?: boolean };

/** Fills its container. Without the real photo it shows a decorative placeholder. */
export function Photo({ name, alt, sizes, first = false }: Props) {
  const url = photoUrl(`${name}.jpg`);
  return url ? (
    <Image src={url} alt={alt} sizes={sizes} preload={first} fill />
  ) : (
    <Image src="/placeholder.svg" alt="" fill unoptimized />
  );
}
