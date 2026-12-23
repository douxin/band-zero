import { memo, useState } from 'react';
import { INSTRUMENT_BY_ID, type InstrumentId } from '../../shared/instruments';

interface InstrumentIconProps {
  instrument: InstrumentId;
  size: number;
  alt?: string;
}

export const InstrumentIcon = memo(function InstrumentIcon({ instrument, size, alt = '' }: InstrumentIconProps) {
  const [failedId, setFailedId] = useState<InstrumentId>();
  if (failedId === instrument) return <VectorIcon instrument={instrument} size={size} alt={alt} />;

  return (
    <img className="instrument-icon" src={`/instruments/${instrument}.png`} alt={alt}
      width={size} height={size} loading="lazy" decoding="async" draggable={false}
      onError={() => setFailedId(instrument)} />
  );
});

function VectorIcon({ instrument, size, alt }: InstrumentIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className: 'instrument-icon',
    style: { color: INSTRUMENT_BY_ID.get(instrument)?.color },
    role: 'img',
    'aria-label': alt || undefined,
    'aria-hidden': !alt,
  };

  switch (instrument) {
    case 'jazz-piano':
    case 'celesta':
    case 'grand-piano':
      return (
        <svg {...common}>
          <rect x="2.5" y="4.5" width="19" height="15" rx="2.2" />
          <path d="M2.5 14h19" strokeOpacity="0.35" />
          <path d="M7.5 14v5.5M12 14v5.5M16.5 14v5.5" />
          <rect x="6" y="4.5" width="2.4" height="8" rx="0.5" fill="currentColor" stroke="none" />
          <rect x="10.8" y="4.5" width="2.4" height="8" rx="0.5" fill="currentColor" stroke="none" />
          <rect x="15.6" y="4.5" width="2.4" height="8" rx="0.5" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'electric-piano':
      return (
        <svg {...common}>
          <rect x="2.5" y="6" width="19" height="12" rx="2" />
          <path d="M2.5 10.5h19" />
          <circle cx="6" cy="8.25" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="9.2" cy="8.25" r="0.9" fill="currentColor" stroke="none" />
          <path d="M14 8.25h4.5" />
          <path d="M7 10.5v7.5M12 10.5v7.5M17 10.5v7.5" />
          <rect x="9" y="10.5" width="2" height="4.5" fill="currentColor" stroke="none" />
          <rect x="14" y="10.5" width="2" height="4.5" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'pipa':
    case 'acoustic-guitar':
      return (
        <svg {...common}>
          <path d="M14.5 9.5L20 4" />
          <path d="M18.5 3.5l2 2" />
          <path d="M12.6 11.4a3.2 3.2 0 0 0-4.3.2c-1 1-.9 2.3-1.6 3a4.3 4.3 0 1 0 6.1 6.1c.7-.7 2-.6 3-1.6a3.2 3.2 0 0 0 .2-4.3z" />
          <circle cx="10.5" cy="14.5" r="1.4" />
          <path d="M7.8 17.2l1.6-1.6" />
        </svg>
      );

    case 'overdrive-guitar':
    case 'distortion-guitar':
    case 'electric-guitar':
      return (
        <svg {...common}>
          <path d="M14.2 9.8L20.5 3.5" />
          <path d="M18.8 2.8l2.4 2.4" />
          <path d="M11 8.8l3.8 1.4-1.2 2.4 2.2 1.2-2.6 5.2a3.8 3.8 0 0 1-5.4.8l-2.6-2.6a3.8 3.8 0 0 1 .8-5.4L11 8.8z" />
          <path d="M8.5 15.5l2.5-2.5" />
          <path d="M10.5 17.5l2.2-2.2" />
        </svg>
      );

    case 'electric-bass':
      return (
        <svg {...common}>
          <path d="M13.5 10.5L20.5 3.5" />
          <circle cx="19" cy="3.5" r="0.8" fill="currentColor" stroke="none" />
          <circle cx="20.8" cy="5.3" r="0.8" fill="currentColor" stroke="none" />
          <path d="M10.2 9.2c1.2-.8 2.8-.2 3.4 1l1.8 3.2c.9 1.6.5 3.7-1 4.9l-1.5 1.2a4.2 4.2 0 0 1-5.8-.6l-1.8-2.1a4 4 0 0 1 .5-5.6l4.4-2z" />
          <path d="M8.2 14.5h3.5M8.8 16.8h2.6" />
        </svg>
      );

    case 'electronic-drum-kit':
    case 'drum-kit':
      return (
        <svg {...common}>
          <circle cx="12" cy="14.5" r="5.2" />
          <circle cx="12" cy="14.5" r="1.8" />
          <path d="M3 7.5h6M15 7.5h6" />
          <path d="M6 7.5V19M18 7.5V19" strokeOpacity="0.65" />
          <path d="M8.2 10.5L6.5 8.8M15.8 10.5l1.7-1.7" />
          <path d="M9.5 19.5L8 21M14.5 19.5L16 21" />
        </svg>
      );

    case 'strings-ensemble':
      return (
        <svg {...common}>
          <path d="M6.5 4v16M12 3v18M17.5 4v16" strokeOpacity="0.55" />
          <path d="M3.5 15.5c3-5.5 6-5.5 8.5 0s5.5 5.5 8.5 0" />
          <path d="M3.5 10c3-4.5 6-4.5 8.5 0s5.5 4.5 8.5 0" strokeOpacity="0.7" />
        </svg>
      );

    case 'viola':
    case 'violin':
      return (
        <svg {...common}>
          <path d="M14.5 9.5L20 4" />
          <path d="M19.2 3.2l1.6 1.6" />
          <path d="M12.8 11.2c-1.1-1.1-2.7-1.2-3.7-.2-.7.7-.6 1.7-1.3 2.4-.7.7-1.7.6-2.4 1.3a3.6 3.6 0 1 0 5.1 5.1c.7-.7.6-1.7 1.3-2.4.7-.7 1.7-.6 2.4-1.3 1-1 .9-2.6-.2-3.7z" />
          <path d="M4 20L20 4" strokeOpacity="0.45" strokeDasharray="1.5 2.5" />
        </svg>
      );

    case 'acoustic-bass':
    case 'contrabass':
    case 'cello':
      return (
        <svg {...common}>
          <path d="M12 2.5v17" />
          <path d="M10.2 3.5h3.6" />
          <path d="M12 7.5c-2.5 0-3.6 1.5-3.4 3.2.2 1.2 1 1.7.9 2.5-.1 1-1.7 1.7-1.7 3.5 0 2 1.8 3.3 4.2 3.3s4.2-1.3 4.2-3.3c0-1.8-1.6-2.5-1.7-3.5-.1-.8.7-1.3.9-2.5.2-1.7-.9-3.2-3.4-3.2z" />
          <path d="M12 19.8v2.2" />
        </svg>
      );

    case 'dizi':
    case 'xiao':
    case 'piccolo':
    case 'flute':
      return (
        <svg {...common}>
          <path d="M3.5 18.5L18.5 3.5l2 2L5.5 20.5z" />
          <circle cx="9.2" cy="14.8" r="0.85" fill="currentColor" stroke="none" />
          <circle cx="11.8" cy="12.2" r="0.85" fill="currentColor" stroke="none" />
          <circle cx="14.4" cy="9.6" r="0.85" fill="currentColor" stroke="none" />
          <path d="M17.2 6.8l1.2 1.2" />
        </svg>
      );

    case 'pizzicato-strings':
      return (
        <svg {...common}>
          <path d="M5 3v18M10 3l3 9-3 9M17 3v18M20 9l2-2m-2 6h2" />
          <circle cx="13" cy="12" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'harp':
      return (
        <svg {...common}>
          <path d="M4 3q5 5 10 2t6 2Q18 17 7 21H4ZM4 18h7M8 6v12m4-12v10m4-11v7" />
        </svg>
      );
    case 'french-horn':
      return (
        <svg {...common}>
          <circle cx="9.5" cy="14" r="7" />
          <circle cx="9.5" cy="14" r="3.3" />
          <path d="M10 7q7 0 11-4v11l-5-2M6 8 4 4M2 5l4-2" />
        </svg>
      );
    case 'trumpet':
      return (
        <svg {...common}>
          <path d="M2 10h13l6-4v11l-6-4H7a2 2 0 0 0 0 4h6v-7M7 7v3m3-3v3m3-3v3M2 9v2" />
        </svg>
      );
    case 'trombone':
      return (
        <svg {...common}>
          <path d="M2 10h14l5-4v8l-5-2H8a3 3 0 0 0 0 6h10a2 2 0 0 0 0-4H9m2 0v4M2 9v2" />
        </svg>
      );
    case 'tuba':
      return (
        <svg {...common}>
          <path d="M3 3h11l-4 6v7a2 2 0 1 0 4 0V9a3 3 0 0 1 6 0v6a7 7 0 0 1-14 0V9ZM10 12h7m-7 3h7" />
        </svg>
      );
    case 'english-horn':
    case 'bass-clarinet':
    case 'suona':
    case 'oboe':
    case 'clarinet':
      return (
        <svg {...common}>
          <path d="M15 6l3 3-9 10-1 3-6-6 3-1ZM17 7l4-4M12 10l2 2m-5 1 2 2m-5 1 2 2" />
          {instrument === 'clarinet' && <path d="M18 5l1 1m-6 2 3 3" />}
        </svg>
      );
    case 'contrabassoon':
    case 'bassoon':
      return (
        <svg {...common}>
          <path d="M6 3h5v15h3V8h3v11q0 2-2 2H8q-2 0-2-2ZM15 8q0-4 6-3M7 8h3m-3 4h3" />
        </svg>
      );
    case 'timpani':
      return (
        <svg {...common}>
          <path d="M3 9h18a9 9 0 0 1-18 0ZM7 17l-2 4m12-4 2 4M5 2l5 5m9-5-5 5" />
          <circle cx="10" cy="7" r="1" /><circle cx="14" cy="7" r="1" />
        </svg>
      );
    case 'tubular-bells':
      return (
        <svg {...common}>
          <path d="M3 3h18M5 4v17h4V4m1 0v14h4V4m1 0v11h4V4" />
        </svg>
      );
    case 'xylophone':
    case 'vibraphone':
    case 'marimba':
    case 'glockenspiel':
      return (
        <svg {...common}>
          <path d="M3 4h4v16H3zM10 6h4v12h-4zM17 8h4v8h-4zM7 10h3m4 0h3M7 14h3m4 0h3" />
        </svg>
      );
    case 'choir':
      return (
        <svg {...common}>
          <circle cx="12" cy="7" r="3" /><circle cx="4.5" cy="9" r="2" /><circle cx="19.5" cy="9" r="2" />
          <path d="M2 18v-3q1-2 3-2m17 5v-3q-1-2-3-2M7 13l5 2 5-2v6l-5 2-5-2ZM12 15v6" />
        </svg>
      );
    case 'synth-fx':
    case 'synth-pad':
      return (
        <svg {...common}>
          <path d="M2.5 14.5C5 7.5 8 7.5 10.5 14.5s5.5 7 8.5 0c.8-1.8 1.6-3.2 2.5-3.8" />
          <path d="M2.5 10.5C5 5.5 8 5.5 10.5 10.5s5.5 5 8.5 0" strokeOpacity="0.45" />
        </svg>
      );

    case 'synth-bass':
    case 'synth-lead':
      return (
        <svg {...common}>
          <path d="M2.5 16L7.5 7v10L13 7v10l5.5-9v8l3-3.5" />
        </svg>
      );

    case 'soprano-sax':
    case 'alto-sax':
    case 'tenor-sax':
    case 'baritone-sax':
      return (
        <svg {...common}>
          <path d="M5 4h3q5-4 6 2l3 10a5 5 0 1 1-10 1l-1-4-2-3 7-2-1 4 1 4q1 2 2 0L11 6Q10 4 8 5H5Z" />
          <path d="M13 9l2-.5m-1 4 2-.5" />
        </svg>
      );
    case 'pipe-organ':
      return (
        <svg {...common}>
          <path d="M3 18V9h3v9m1 0V5h3v13m0 0V2h4v16m0 0V5h3v13m1 0V9h3v9M2 18h20v3H2Z" />
        </svg>
      );
    case 'guzheng':
    case 'guqin':
    case 'yangqin':
      return (
        <svg {...common}>
          <path d="M5 6h14l3 12H2ZM5 10h14M4 14h16m-9-6-2 8m7-8-2 8" />
        </svg>
      );
    case 'erhu':
      return (
        <svg {...common}>
          <path d="M10 2v18M8 4h5M8 7h5M6 16h9v5H6zM2 15l20-5M2 15l1-2 18-5" />
        </svg>
      );
    case 'taiko':
    case 'orchestral-bass-drum':
      return (
        <svg {...common}>
          <circle cx="11" cy="12" r="8" /><circle cx="11" cy="12" r="5" />
          <path d="m11 12 10-9M6 19l-1 2m11-2 1 2" />
        </svg>
      );
    case 'gong':
      return (
        <svg {...common}>
          <path d="M2 3h20M4 4v17M20 4v17M9 3v4m6-4v4" />
          <circle cx="12" cy="13" r="6.5" /><circle cx="12" cy="13" r="2" />
        </svg>
      );
    case 'orchestral-cymbals':
      return (
        <svg {...common}>
          <path d="M2 11 19 5M5 19l17-6M7 9q1-5 5-2m0 10q3 3 5-2M9 2l1 2m4 16 1 2" />
        </svg>
      );
    case 'music-box':
      return (
        <svg {...common}>
          <path d="M3 14h16v7H3Zm2-2L3 5l14-3 2 7M9 17h4m6 1h3v-4M14 6v5" />
          <ellipse cx="12" cy="11" rx="2" ry="1.4" />
        </svg>
      );
    case 'accordion':
      return (
        <svg {...common}>
          <path d="M2 5h5v14H2zM17 5h5v14h-5zM7 7l3-2 2 2 2-2 3 2M7 17l3 2 2-2 2 2 3-2M10 5v14m4-14v14M2 9h3m-3 3h3m-3 3h3" />
        </svg>
      );
    case 'synth-arp':
      return <svg {...common}><path d="M2 18h4v-5h4V8h4V3h4v15h4" /></svg>;

    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
        </svg>
      );
  }
}
