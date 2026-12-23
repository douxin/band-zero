// The two locally bundled sheets each contain two columns and four rows.
export function Cover({ id, version }: { id: string; version?: string }) {
  const base = id.replace(/(-copy(-\d+)?)+$/, '');
  const hash = [...base].reduce((v, c) => (v * 31 + c.charCodeAt(0)) >>> 0, 0);
  const index = hash % 16;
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
