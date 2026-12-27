import Image from 'next/image';

/** Small pictures that open in full size. They are served only to people who may see them. */
export function Photos({ keys }: { keys: string[] }) {
  if (keys.length === 0) return null;
  return (
    <span className="photos">
      {keys.map((key, index) => (
        <a key={key} href={`/portal/files/${key}`} target="_blank">
          {/* Not resized by Next.js, because that would skip the permission check. */}
          <Image
            src={`/portal/files/${key}`}
            alt={`Photo ${index + 1} of ${keys.length}, opens in a new tab`}
            width={160}
            height={120}
            unoptimized
          />
        </a>
      ))}
    </span>
  );
}
