import { SPARES, type Art, type GoodsKey } from '@kahmo/disguise';
import { seeded } from '../seed.ts';

/** Drawn like the plates in old expedition reports: flat colour first, then an inked line. */
const FINDS: Record<GoodsKey, React.ReactNode> = {
  // A scallop.
  xlm: (
    <>
      <path
        className="flesh"
        d="M50 88C40 88 33 84 31 78 14 70 6 54 10 38 14 22 30 11 50 11S86 22 90 38C94 54 86 70 69 78 67 84 60 88 50 88Z"
      />
      <path
        className="ink"
        d="M50 88C40 88 33 84 31 78 14 70 6 54 10 38 14 22 30 11 50 11S86 22 90 38C94 54 86 70 69 78 67 84 60 88 50 88ZM50 80V13M46 79L33 15M42 77L18 25M38 74L10 41M54 79L67 15M58 77L82 25M62 74L90 41M31 78Q50 70 69 78"
      />
      <path className="ink thin" d="M15 54Q50 30 85 54M22 64Q50 46 78 64" />
    </>
  ),
  // An oyster on the half shell: long, uneven and frilled, with the pearl near its lip.
  usdc: (
    <>
      <path
        className="flesh dark"
        d="M27 9C40 5 52 9 62 18 72 25 84 33 88 47 93 60 90 74 80 82 70 91 57 90 47 85 35 81 24 73 18 61 11 49 12 37 15 27 17 18 20 12 27 9Z"
      />
      <path
        className="nacre"
        d="M31 19C41 16 50 21 57 28 67 35 76 43 79 54 81 66 75 75 65 78 54 80 43 74 35 66 26 57 22 46 23 35 24 27 26 21 31 19Z"
      />
      <path
        className="ink"
        d="M27 9C40 5 52 9 62 18 72 25 84 33 88 47 93 60 90 74 80 82 70 91 57 90 47 85 35 81 24 73 18 61 11 49 12 37 15 27 17 18 20 12 27 9ZM31 19C41 16 50 21 57 28 67 35 76 43 79 54 81 66 75 75 65 78 54 80 43 74 35 66 26 57 22 46 23 35 24 27 26 21 31 19Z"
      />
      <path
        className="ink thin"
        d="M29 27C38 25 46 30 53 37M27 35C33 34 38 37 43 42M31 11C34 13 35 15 36 18M66 23C65 27 64 30 62 32M85 43C81 45 79 46 77 48M89 62C85 62 83 62 80 62M76 84C73 81 72 79 70 77M53 87C54 84 54 82 55 79M33 78C36 75 38 73 39 70M18 56C22 55 24 55 27 54M14 38C17 39 20 39 23 39"
      />
      <circle className="pearl" cx="61" cy="62" r="7.5" />
      <circle className="ink" cx="61" cy="62" r="7.5" />
      <path className="ink thin" d="M57 60Q59 57 62 57M52 68C56 73 64 74 69 70" />
    </>
  ),
  // A branch of precious coral.
  eurc: (
    <>
      <path
        className="branch"
        d="M50 92C52 76 47 66 49 52 50 40 47 30 50 14M49 66C38 60 31 52 30 38M31 46C24 42 20 36 19 27M49 54C60 50 68 42 69 28M67 37C75 34 80 28 81 20M50 34C43 29 40 23 40 15M50 78C62 76 72 68 77 56M74 62C81 61 87 57 90 50"
      />
      <path className="ink thin" d="M33 92H69M38 96H63" />
    </>
  ),
  // A sealed jar from a wreck.
  unknown: (
    <>
      <path
        className="flesh dark"
        d="M41 14H59V26C76 32 82 48 77 64 73 78 63 86 50 90 37 86 27 78 23 64 18 48 24 32 41 26Z"
      />
      <path
        className="ink"
        d="M41 14H59V26C76 32 82 48 77 64 73 78 63 86 50 90 37 86 27 78 23 64 18 48 24 32 41 26ZM38 14H62M41 20C30 18 26 26 30 33M59 20C70 18 74 26 70 33"
      />
      <path className="ink thin" d="M24 46Q50 54 78 46M24 53Q50 61 78 53M33 70L39 79M61 38L66 44" />
    </>
  ),
};

/** Spare finds, in the same order as their names. */
const SPARE_FINDS: readonly React.ReactNode[] = [
  // Starfish
  <>
    <path
      className="flesh"
      d="M41.2 39.9C45.8 -7.9 63.7 -6.4 58.8 39.9C105.6 29.5 109.8 47.0 64.3 56.6C88.6 98.0 73.3 107.3 50.0 67.0C18.2 102.9 4.6 91.2 35.7 56.6C-8.2 37.5 -1.3 20.9 41.2 39.9Z"
    />
    <path
      className="ink"
      d="M41.2 39.9C45.8 -7.9 63.7 -6.4 58.8 39.9C105.6 29.5 109.8 47.0 64.3 56.6C88.6 98.0 73.3 107.3 50.0 67.0C18.2 102.9 4.6 91.2 35.7 56.6C-8.2 37.5 -1.3 20.9 41.2 39.9Z"
    />
    <path
      className="ink"
      d="M51.0 36.0h.1M51.5 27.0h.1M52.0 19.1h.1M65.5 48.0h.1M74.2 45.7h.1M81.9 43.7h.1M58.6 65.5h.1M63.5 73.1h.1M67.8 79.8h.1M39.8 64.4h.1M34.1 71.3h.1M29.0 77.5h.1M35.1 46.2h.1M26.7 42.9h.1M19.3 39.9h.1"
    />
  </>,
  // Sea urchin
  <>
    <path
      className="flesh dark"
      d="M47.1 27.2L48.7 7.0L52.9 27.2L60.6 15.6L58.5 28.6L68.0 14.1L63.6 31.2L80.8 19.6L68.0 35.1L79.8 29.1L71.3 39.8L89.0 38.4L73.3 45.3L93.5 44.4L74.0 51.0L86.5 57.3L73.3 56.7L88.8 64.4L71.3 62.2L84.9 77.8L68.0 66.9L75.4 77.9L63.6 70.8L67.2 88.2L58.5 73.4L61.8 93.4L52.9 74.8L48.2 88.0L47.1 74.8L41.4 91.1L41.5 73.4L27.6 88.9L36.4 70.8L26.3 79.4L32.0 66.9L15.1 72.6L28.7 62.2L9.3 67.8L26.7 56.7L13.1 53.6L26.0 51.0L9.2 47.3L26.7 45.3L9.7 33.4L28.7 39.8L18.9 30.9L32.0 35.1L24.4 19.0L36.4 31.2L31.3 17.9L41.5 28.6L42.8 13.7Z"
    />
    <path
      className="ink"
      d="M47.1 27.2L48.7 7.0L52.9 27.2L60.6 15.6L58.5 28.6L68.0 14.1L63.6 31.2L80.8 19.6L68.0 35.1L79.8 29.1L71.3 39.8L89.0 38.4L73.3 45.3L93.5 44.4L74.0 51.0L86.5 57.3L73.3 56.7L88.8 64.4L71.3 62.2L84.9 77.8L68.0 66.9L75.4 77.9L63.6 70.8L67.2 88.2L58.5 73.4L61.8 93.4L52.9 74.8L48.2 88.0L47.1 74.8L41.4 91.1L41.5 73.4L27.6 88.9L36.4 70.8L26.3 79.4L32.0 66.9L15.1 72.6L28.7 62.2L9.3 67.8L26.7 56.7L13.1 53.6L26.0 51.0L9.2 47.3L26.7 45.3L9.7 33.4L28.7 39.8L18.9 30.9L32.0 35.1L24.4 19.0L36.4 31.2L31.3 17.9L41.5 28.6L42.8 13.7Z"
    />
    <circle className="flesh dark" cx="50" cy="51" r="22" />
    <circle className="ink" cx="50" cy="51" r="22" />
    <path
      className="lights"
      d="M50 36h.1M50 44h.1M50 58h.1M50 66h.1M40 40h.1M37 50h.1M40 61h.1M60 40h.1M63 50h.1M60 61h.1"
    />
  </>,
  // Tube sponge
  <>
    <path
      className="flesh"
      d="M22 92C18 72 20 52 17 36 23 30 33 30 39 36 38 50 40 58 41 66 41 46 40 28 38 16 45 9 58 9 64 16 62 34 61 52 62 68 64 60 66 54 65 46 71 41 80 42 85 47 83 64 84 78 78 92Z"
    />
    <path
      className="ink"
      d="M22 92C18 72 20 52 17 36 23 30 33 30 39 36 38 50 40 58 41 66 41 46 40 28 38 16 45 9 58 9 64 16 62 34 61 52 62 68 64 60 66 54 65 46 71 41 80 42 85 47 83 64 84 78 78 92ZM17 36Q28 43 39 36M38 16Q51 25 64 16M65 46Q75 53 85 47"
    />
    <path
      className="ink thin"
      d="M26 52v4M32 62v4M27 74v4M46 34v4M55 44v4M48 56v4M56 66v4M50 80v4M72 62v4M76 74v4M70 82v4"
    />
  </>,
  // Anemone
  <>
    <path className="flesh dark" d="M30 92C34 78 33 66 30 56H70C67 66 66 78 70 92Z" />
    <path
      className="branch"
      d="M33 56C26 48 18 44 14 32M39 55C33 42 26 34 27 20M46 55C44 40 38 30 41 14M54 55C56 40 62 28 58 13M61 55C67 42 74 34 73 20M67 56C74 48 82 44 86 32"
    />
    <path className="ink" d="M30 92C34 78 33 66 30 56H70C67 66 66 78 70 92ZM22 92H78" />
    <path className="ink thin" d="M40 62Q42 76 39 88M50 62V88M60 62Q58 76 61 88" />
  </>,
  // Barnacles
  <>
    <path
      className="nacre"
      d="M27 86C30 57 39 41 42 22Q56 14 70 22C73 41 82 57 85 86Q56 91 27 86Z"
    />
    <path className="ink" d="M27 86C30 57 39 41 42 22Q56 14 70 22C73 41 82 57 85 86Q56 91 27 86Z" />
    <path className="flesh dark" d="M42 22Q56 32 70 22Q56 14 42 22Z" />
    <path
      className="ink thin"
      d="M42 22Q56 32 70 22Q56 14 42 22ZM47 29Q43 54 39 84M53 30Q52 54 51 84M60 30Q61 54 63 84M65 29Q69 54 74 84"
    />
    <path className="nacre" d="M4 88C7 72 12 63 15 52Q25 46 35 52C38 63 43 72 46 88Q25 93 4 88Z" />
    <path className="ink" d="M4 88C7 72 12 63 15 52Q25 46 35 52C38 63 43 72 46 88Q25 93 4 88Z" />
    <path className="flesh dark" d="M15 52Q25 60 35 52Q25 46 15 52Z" />
    <path
      className="ink thin"
      d="M15 52Q25 60 35 52Q25 46 15 52ZM19 59Q16 70 13 86M23 60Q22 70 21 86M28 60Q29 70 30 86M32 59Q35 70 38 86"
    />
    <path
      className="nacre"
      d="M61 89C64 76 67 69 70 60Q78 56 86 60C89 69 92 76 95 89Q78 94 61 89Z"
    />
    <path className="ink" d="M61 89C64 76 67 69 70 60Q78 56 86 60C89 69 92 76 95 89Q78 94 61 89Z" />
    <path className="flesh dark" d="M70 60Q78 66 86 60Q78 56 70 60Z" />
    <path
      className="ink thin"
      d="M70 60Q78 66 86 60Q78 56 70 60ZM73 67Q71 74 68 87M76 68Q76 74 75 87M80 68Q81 74 82 87M83 67Q86 74 88 87"
    />
  </>,
  // A glass float in its rope net, the kind that drifts off old fishing gear
  <>
    <circle className="nacre" cx="50" cy="55" r="35" />
    <circle className="ink" cx="50" cy="55" r="35" />
    <path
      className="branch rope"
      d="M50 20C30 36 24 62 38 88M50 20C70 36 76 62 62 88M16 47C34 60 66 60 84 47M21 74C36 64 64 64 79 74M50 20C46 12 54 12 50 20"
    />
    <path className="ink thin" d="M26 40Q30 32 37 28" />
  </>,
  // Kelp
  <>
    <path
      className="flesh"
      d="M44 95C52 78 43 66 49 53 53 42 43 34 48 21 50 15 49 11 47 6L52 5C55 11 55 16 53 23 49 34 59 42 55 54 50 66 58 79 50 95Z"
    />
    <path
      className="flesh"
      d="M49 76C35 80 21 73 12 58 29 54 43 61 49 76ZM54 60C66 62 80 53 88 38 71 36 57 45 54 60ZM47 43C34 45 23 36 16 22 32 20 44 28 47 43ZM53 29C63 30 73 21 78 7 63 8 53 16 53 29Z"
    />
    <path
      className="ink"
      d="M44 95C52 78 43 66 49 53 53 42 43 34 48 21 50 15 49 11 47 6L52 5C55 11 55 16 53 23 49 34 59 42 55 54 50 66 58 79 50 95ZM49 76C35 80 21 73 12 58 29 54 43 61 49 76ZM54 60C66 62 80 53 88 38 71 36 57 45 54 60ZM47 43C34 45 23 36 16 22 32 20 44 28 47 43ZM53 29C63 30 73 21 78 7 63 8 53 16 53 29Z"
    />
    <path
      className="ink thin"
      d="M45 73Q31 68 18 60M58 57Q71 50 82 41M44 40Q33 33 22 25M56 26Q66 20 74 11"
    />
  </>,
  // Shark tooth
  <>
    <path className="nacre" d="M24 36C34 42 66 42 76 36 72 58 62 78 52 94 38 80 28 58 24 36Z" />
    <path
      className="flesh dark"
      d="M14 34C10 20 20 10 32 12 38 20 62 20 68 12 80 10 90 20 86 34 68 44 32 44 14 34Z"
    />
    <path
      className="ink"
      d="M24 38C28 58 38 80 52 94 62 78 72 58 76 38M14 34C10 20 20 10 32 12 38 20 62 20 68 12 80 10 90 20 86 34 68 44 32 44 14 34Z"
    />
    <path
      className="ink thin"
      d="M50 50Q53 68 52 84M38 48Q42 62 46 72M63 48Q61 60 58 70M24 24L28 30M74 30L78 23"
    />
  </>,
];

export function Find({ goods }: { goods: Art }) {
  return (
    <svg className="find" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {typeof goods === 'number' ? SPARE_FINDS[goods % SPARES] : FINDS[goods]}
    </svg>
  );
}

const CREATURES: readonly React.ReactNode[] = [
  // Nautilus
  <>
    <path
      className="flesh"
      d="M50 80C28 80 12 65 12 45 12 25 28 12 47 12 65 12 78 24 78 41L70 60Z"
    />
    <path
      className="flesh dark"
      d="M78 41C82 44 88 45 93 43 90 50 86 52 82 52 87 55 92 59 93 64 86 64 80 61 77 58 80 64 81 71 79 77 73 73 71 66 70 60Z"
    />
    <path
      className="ink"
      d="M70 60C65 74 58 80 50 80 28 80 12 65 12 45 12 25 28 12 47 12 65 12 78 24 78 41 78 50 70 55 62 53 54 51 52 43 57 39M78 41C82 44 88 45 93 43 90 50 86 52 82 52 87 55 92 59 93 64 86 64 80 61 77 58 80 64 81 71 79 77 73 73 71 66 70 60"
    />
    <path
      className="ink thin"
      d="M22 26Q38 34 47 44M13 44Q32 44 46 48M18 61Q34 54 48 51M32 74Q42 62 52 54M40 13Q48 26 53 40M61 15Q62 28 59 38"
    />
  </>,
  // Jellyfish
  <>
    <path
      className="flesh"
      d="M16 44C16 24 31 11 50 11S84 24 84 44C78 50 73 45 67 49 61 44 56 50 50 46 44 50 39 44 33 49 27 45 22 50 16 44Z"
    />
    <path
      className="ink"
      d="M16 44C16 24 31 11 50 11S84 24 84 44C78 50 73 45 67 49 61 44 56 50 50 46 44 50 39 44 33 49 27 45 22 50 16 44ZM26 48C22 60 31 68 25 84M40 47C36 60 45 70 39 90M59 47C64 60 54 70 61 90M74 48C78 60 69 68 75 84"
    />
    <path
      className="ink thin"
      d="M50 13V45M36 16C31 25 30 35 32 46M64 16C69 25 70 35 68 46M49 48C45 62 54 72 49 82"
    />
  </>,
  // Anglerfish
  <>
    <path
      className="flesh dark"
      d="M12 58C12 38 30 28 50 29 64 30 74 38 79 47L93 36 90 55 94 73 79 63C72 76 56 82 41 80 24 78 12 71 12 58Z"
    />
    <path
      className="ink"
      d="M12 58C12 38 30 28 50 29 64 30 74 38 79 47L93 36 90 55 94 73 79 63C72 76 56 82 41 80 24 78 12 71 12 58ZM12 56L40 61C36 69 28 72 18 71M42 29C38 14 26 8 17 17"
    />
    <path className="teeth" d="M17 57L19 64 22 58 25 65 28 59 31 66 34 60 36 65 38 61" />
    <circle className="pearl" cx="15" cy="20" r="4.5" />
    <circle className="ink" cx="37" cy="46" r="4" />
    <path
      className="ink thin"
      d="M52 44Q60 52 54 64M62 46Q69 54 64 64M83 48L88 45M84 55H90M83 61L89 66"
    />
  </>,
  // Octopus
  <>
    <path
      className="flesh"
      d="M33 46C27 26 36 10 51 10S74 27 67 46C75 54 83 57 91 50 90 65 78 69 68 63 74 74 82 78 89 76 82 88 67 85 60 72 60 82 56 90 47 92 51 84 50 78 47 70 41 84 26 89 14 80 24 79 31 72 33 62 24 69 11 66 9 52 18 58 27 54 33 46Z"
    />
    <path
      className="ink"
      d="M33 46C27 26 36 10 51 10S74 27 67 46C75 54 83 57 91 50 90 65 78 69 68 63 74 74 82 78 89 76 82 88 67 85 60 72 60 82 56 90 47 92 51 84 50 78 47 70 41 84 26 89 14 80 24 79 31 72 33 62 24 69 11 66 9 52 18 58 27 54 33 46Z"
    />
    <path
      className="ink thin"
      d="M42 43H47M55 43H60M44 20Q50 16 57 20M17 61L19 64M25 62L26 66M77 65L78 61M70 78L73 75M37 78L34 75"
    />
  </>,
  // Seahorse
  <>
    <path
      className="flesh"
      d="M46 21C54 10 70 15 69 28 68 36 63 38 63 45 63 55 68 60 65 70 62 82 48 87 41 79 36 73 41 65 48 68 45 71 48 75 52 72 57 67 50 58 47 50 44 42 46 36 45 32L25 35 24 30 43 26Z"
    />
    <path
      className="ink"
      d="M46 21C54 10 70 15 69 28 68 36 63 38 63 45 63 55 68 60 65 70 62 82 48 87 41 79 36 73 41 65 48 68 45 71 48 75 52 72 57 67 50 58 47 50 44 42 46 36 45 32L25 35 24 30 43 26ZM53 15L51 8 57 12 61 7 63 14M66 44C75 44 78 50 75 57L66 58"
    />
    <circle className="ink" cx="53" cy="23" r="2" />
    <path className="ink thin" d="M48 42L62 41M48 50L63 48M52 58L66 57M54 66L66 65M52 74L62 76" />
  </>,
  // Crab
  <>
    <path className="flesh" d="M50 38C68 38 80 47 80 58S67 77 50 77 20 69 20 58 32 38 50 38Z" />
    <path
      className="flesh"
      d="M24 47C12 43 6 31 13 19L21 27 25 15C34 21 34 35 29 43ZM76 47C88 43 94 31 87 19L79 27 75 15C66 21 66 35 71 43Z"
    />
    <path
      className="ink"
      d="M50 38C68 38 80 47 80 58S67 77 50 77 20 69 20 58 32 38 50 38ZM24 47C12 43 6 31 13 19L21 27 25 15C34 21 34 35 29 43ZM76 47C88 43 94 31 87 19L79 27 75 15C66 21 66 35 71 43ZM20 60L6 64 5 74M24 69L13 78 14 87M80 60L94 64 95 74M76 69L87 78 86 87M43 38V31M57 38V31"
    />
    <path className="ink thin" d="M36 52Q50 46 64 52M40 64Q50 69 60 64" />
  </>,
  // Ray
  <>
    <path
      className="flesh dark"
      d="M50 13C58 21 76 27 93 45 78 48 65 57 58 69L50 74 42 69C35 57 22 48 7 45 24 27 42 21 50 13Z"
    />
    <path
      className="ink"
      d="M50 13C58 21 76 27 93 45 78 48 65 57 58 69L50 74 42 69C35 57 22 48 7 45 24 27 42 21 50 13ZM50 74C49 82 53 88 49 96M42 69L37 76 45 74M58 69L63 76 55 74"
    />
    <path
      className="ink thin"
      d="M50 27V68M43 27L42 24M57 27L58 24M20 43Q36 43 44 54M80 43Q64 43 56 54"
    />
  </>,
  // Lanternfish
  <>
    <path
      className="flesh"
      d="M8 50C18 34 36 28 53 32 65 35 73 41 78 48L93 35 89 51 93 67 78 55C70 65 54 72 38 70 24 68 14 60 8 50Z"
    />
    <path
      className="ink"
      d="M8 50C18 34 36 28 53 32 65 35 73 41 78 48L93 35 89 51 93 67 78 55C70 65 54 72 38 70 24 68 14 60 8 50ZM8 50L20 54M44 30L55 18 60 34M46 71L52 80 57 67"
    />
    <circle className="nacre" cx="24" cy="46" r="7" />
    <circle className="ink" cx="24" cy="46" r="7" />
    <circle className="ink" cx="24" cy="46" r="2.5" />
    <path className="ink thin" d="M35 38Q41 50 35 63M46 50H74M50 43H68M50 57H68" />
    <path className="lights" d="M30 65h.1M38 66.500h.1M46 66h.1M54 64h.1M62 60.500h.1" />
  </>,
];

export function Creature({ address }: { address: string }) {
  const next = seeded(address);
  const drawing = CREATURES[next(CREATURES.length)];
  const tint = next(4);
  return (
    <svg
      className={`mark tint${tint}${next(2) ? ' turned' : ''}`}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      {drawing}
    </svg>
  );
}

/** Depth lines, as they curve around the sea floor on a printed chart. */
export function DepthLines() {
  return (
    <svg
      className="isobaths"
      viewBox="0 0 400 260"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M-5 40C60 18 96 62 168 46S290 12 405 38" />
      <path d="M-5 78C52 58 104 104 176 86S296 44 405 74" />
      <path d="M-5 124C40 112 96 150 170 134S304 92 405 118" />
      <path d="M-5 176C62 160 120 206 196 184S320 150 405 168" />
      <path d="M-5 226C80 214 132 250 214 232S330 206 405 220" />
    </svg>
  );
}
