const originals = [
  'doomsday-droplet', 'do-not-answer', 'pale-blue-horizon', 'midnight-harbor',
  'cocoon-rebirth', 'astral-chronicle', 'secret-jay', 'rainbow-jay',
  'gymnopedie', 'clair-de-lune', 'chromatic-88',
];

// The two locally bundled sheets each contain two columns and four rows.
export function Cover({ id, version }: { id: string; version?: string }) {
  const base = id.replace(/(-copy(-\d+)?)+$/, '');
  const known = originals.indexOf(base);
  const hash = [...base].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 0);
  const index = known < 0 ? 11 + hash % 5 : known;
  const sheet = index < 8 ? 'collection' : 'studio';
  const cell = index % 8;
  return (
    <span className="cover" aria-hidden="true">
      <span style={{
        backgroundImage: 'url(/covers/' + sheet + '.jpg)',
        backgroundPosition: (cell % 2) * 100 + '% ' + Math.floor(cell / 2) * 100 / 3 + '%',
      }} />
      {version && <img key={version} alt="" loading="lazy"
        src={'/api/projects/' + encodeURIComponent(id) + '/cover?v=' + encodeURIComponent(version)}
        onError={e => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}
