const PATHS = {
  open: 'M7 7h10v10M7 17 17 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
  left: 'M12 19l-7-7 7-7M19 12H5',
  right: 'M5 12h14M12 5l7 7-7 7',
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
