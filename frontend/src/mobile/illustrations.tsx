/**
 * Drawings of the onboarding (Onboarding.tsx). Flat shapes in the colours of the PSIPROD mark: its red, orange and
 * blue, over its ring. The black parts are
 * lighter on the dark theme. `.float-*` move gently (mobile.css).
 */
import type { ReactNode } from "react";

const RED = "#ED2123";
const DEEP = "#B81418";
const ORANGE = "#F58220";
const BLUE = "#233C84";
const INK = "var(--art-ink)";
const PAPER = "#fff";
const SKIN = "#C98A62";

const line = (o: number) => ({ stroke: "currentColor", strokeOpacity: o });
const Bar = ({ x, y, w, o = 0.14, fill = "currentColor", h = 7 }: { x: number; y: number; w: number; o?: number; fill?: string; h?: number }) => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={fill} fillOpacity={o} />;

/** A sheet of paper that stands out on both themes. */
const Sheet = ({ x, y, w, h, r = 14 }: { x: number; y: number; w: number; h: number; r?: number }) => (
  <>
    <rect x={x} y={y + 5} width={w} height={h} rx={r} fill="#000" fillOpacity="0.12" />
    <rect x={x} y={y} width={w} height={h} rx={r} fill={PAPER} {...line(0.12)} />
  </>
);

function Scene({ children, cx = 160, cy = 150 }: { children: ReactNode; cx?: number; cy?: number }) {
  return (
    <svg viewBox="0 0 320 300" className="h-full w-full text-[#15161a]" fill="none" aria-hidden="true">
      <circle cx={cx} cy={cy} r="126" fill={RED} />
      <circle cx={cx} cy={cy} r="98" stroke="#fff" strokeOpacity="0.2" strokeWidth="12" />
      {children}
    </svg>
  );
}

const Phone = ({ x, y, children }: { x: number; y: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect width="124" height="238" rx="24" fill={INK} />
    <rect x="0.75" y="0.75" width="122.5" height="236.5" rx="23.25" stroke="#fff" strokeOpacity="0.16" strokeWidth="1.5" />
    <rect x="7" y="7" width="110" height="224" rx="18" fill={PAPER} />
    {children}
    <rect x="45" y="13" width="34" height="9" rx="4.5" fill={INK} />
  </g>
);

/** The three bars and the ring of the logo, at the size of a small badge. */
const Mark = ({ x, y, s }: { x: number; y: number; s: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <circle r="100" fill={RED} />
    <circle r="68.5" stroke="#fff" strokeWidth="9" />
    <rect x="-4.35" y="-28.8" width="8.7" height="66" rx="4.35" fill="#fff" />
    <rect x="-31.45" y="-28.8" width="8.7" height="35.1" rx="4.35" fill="#fff" />
    <rect x="22.75" y="-28.8" width="8.7" height="35.1" rx="4.35" fill="#fff" />
  </g>
);

/** The whole company in one phone. */
export function WelcomeArt() {
  return (
    <Scene>
      <Phone x={98} y={31}>
        <Mark x={62} y={62} s={0.23} />
        <Bar x={32} y={94} w={60} o={0.8} h={8} />
        <Bar x={42} y={108} w={40} />
        <rect x="18" y="128" width="41" height="41" rx="11" fill={ORANGE} />
        <path d="M29 156v-7m9.5 7v-15M48 156v-11" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
        <rect x="65" y="128" width="41" height="41" rx="11" fill={BLUE} />
        <circle cx="85.5" cy="143" r="5.5" fill="#fff" />
        <path d="M75 159c1-6 5.5-8 10.5-8s9.5 2 10.5 8Z" fill="#fff" />
        <rect x="18" y="175" width="88" height="40" rx="11" fill="currentColor" fillOpacity="0.07" />
        <circle cx="36" cy="195" r="9" fill={RED} />
        <Bar x={52} y={187} w={42} o={0.3} h={6} />
        <Bar x={52} y={199} w={28} h={6} />
      </Phone>
      <g className="float-a">
        <Sheet x={24} y={74} w={88} h={62} />
        <rect x="38" y="87" width="60" height="37" rx="6" fill={ORANGE} />
        <path d="m40 90 28 20 28-20" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="110" cy="77" r="11" fill={INK} />
        <path d="m105 77 3.5 3.5 6-7" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <g className="float-b">
        <Sheet x={210} y={42} w={78} h={74} />
        <path d="M210 56a14 14 0 0 1 14-14h50a14 14 0 0 1 14 14v7h-78Z" fill={BLUE} />
        <path d="M230 36v12m38-12v12" stroke={INK} strokeWidth="5" strokeLinecap="round" />
        {[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => <rect key={`${r}${c}`} x={221 + c * 15} y={71 + r * 13} width="10" height="8" rx="2.5" fill={r === 1 && c === 2 ? RED : "currentColor"} fillOpacity={r === 1 && c === 2 ? 1 : 0.13} />))}
      </g>
      <g className="float-c">
        <Sheet x={206} y={190} w={92} h={58} />
        <Bar x={218} y={202} w={30} o={0.3} h={6} />
        <path d="m219 234 16-10 14 5 17-15 19 4" stroke={RED} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="285" cy="218" r="5" fill={RED} />
      </g>
    </Scene>
  );
}

/** Letters and dates, together. */
export function OfficeArt() {
  return (
    <Scene>
      <path d="M36 196C20 120 74 40 176 38" stroke="#fff" strokeOpacity="0.7" strokeWidth="2.5" strokeDasharray="2 9" strokeLinecap="round" />
      <g className="float-b">
        <Sheet x={150} y={52} w={136} h={126} r={18} />
        <path d="M150 70a18 18 0 0 1 18-18h100a18 18 0 0 1 18 18v14H150Z" fill={BLUE} />
        <path d="M180 43v18m76-18v18" stroke={INK} strokeWidth="7" strokeLinecap="round" />
        {[0, 1, 2, 3].flatMap((r) => [0, 1, 2, 3, 4].map((c) => <rect key={`${r}${c}`} x={163 + c * 23} y={96 + r * 20} width="17" height="13" rx="4" fill={r === 1 && c === 3 ? RED : r === 0 && c === 1 ? ORANGE : "currentColor"} fillOpacity={(r === 1 && c === 3) || (r === 0 && c === 1) ? 1 : 0.1} />))}
      </g>
      <g className="float-a">
        <path d="M34 152 118 96a14 14 0 0 1 16 0l84 56v92a16 16 0 0 1-16 16H50a16 16 0 0 1-16-16Z" fill={DEEP} />
        <rect x="54" y="112" width="144" height="112" rx="10" fill={PAPER} {...line(0.1)} />
        <circle cx="80" cy="136" r="11" fill={ORANGE} />
        <Bar x={99} y={127} w={62} o={0.75} />
        <Bar x={99} y={140} w={40} />
        <Bar x={69} y={160} w={114} />
        <Bar x={69} y={173} w={96} />
        <path d="m34 156 78 51a26 26 0 0 0 28 0l78-51v88a16 16 0 0 1-16 16H50a16 16 0 0 1-16-16Z" fill={INK} />
        <path d="m38 256 66-54m110 54-66-54" stroke="#fff" strokeOpacity="0.16" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <g className="float-c">
        <path d="m172 18 74 12-52 40-4-24Z" fill="#FFC48A" />
        <path d="m190 46 56-16-52 40Z" fill={ORANGE} />
        <path d="m190 46 4 24 9-14Z" fill={DEEP} />
      </g>
    </Scene>
  );
}

/** Answering a client and sending the quote. */
export function ClientsArt() {
  return (
    <Scene>
      <defs>
        <clipPath id="ob-clients">
          <path d="M34 0h252v150a126 126 0 0 1-252 0Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#ob-clients)">
        <path d="M74 300c0-68 34-96 86-96s86 28 86 96Z" fill={INK} />
        <path d="M140 172h40v32c0 13-9 21-20 21s-20-8-20-21Z" fill="#B0734D" />
        <path d="M134 206c6 14 15 21 26 21s20-7 26-21l12 5c-6 20-20 31-38 31s-32-11-38-31Z" fill="#fff" />
      </g>
      <rect x="122" y="92" width="76" height="98" rx="38" fill={SKIN} />
      <circle cx="122" cy="142" r="9" fill={SKIN} />
      <circle cx="198" cy="142" r="9" fill={SKIN} />
      <path d="M118 136c-8-42 12-64 44-64 34 0 48 24 40 64l-7-1c-1-16-8-25-20-28-16 5-34 4-44-1-4 8-6 17-6 29Z" fill={INK} />
      <path d="M143 143v5m34-5v5" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <path d="M137 132c4-3 8-3 12 0m22 0c4-3 8-3 12 0" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <path d="M147 164c7 8 19 8 26 0" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" />
      <g className="float-b">
        <rect x="190" y="26" width="112" height="56" rx="18" fill={BLUE} />
        <path d="M214 76h26l-22 20Z" fill={BLUE} />
        <circle cx="226" cy="54" r="6" fill="#fff" />
        <circle cx="246" cy="54" r="6" fill="#fff" fillOpacity="0.7" />
        <circle cx="266" cy="54" r="6" fill="#fff" fillOpacity="0.4" />
      </g>
      <g className="float-a">
        <Sheet x={14} y={52} w={98} h={58} r={18} />
        <path d="M74 106h24l2 18Z" fill={PAPER} />
        <Bar x={30} y={68} w={64} o={0.6} />
        <Bar x={30} y={83} w={44} />
      </g>
      <g className="float-c">
        <g transform="rotate(8 250 214)">
          <Sheet x={204} y={158} w={92} h={114} />
          <rect x="217" y="171" width="22" height="22" rx="6" fill={RED} />
          <path d="M223 185v-3m5 3v-7m5 7v-5" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
          <Bar x={247} y={173} w={36} o={0.6} h={6} />
          <Bar x={247} y={184} w={24} h={6} />
          <Bar x={217} y={206} w={66} h={6} />
          <Bar x={217} y={218} w={66} h={6} />
          <rect x="217" y="236" width="66" height="22" rx="8" fill={ORANGE} />
          <path d="m243 247 5 5 9-10" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
      <g className="float-b">
        <rect x="26" y="186" width="66" height="66" rx="33" fill={ORANGE} />
        <path d="M46 212a13 13 0 0 1 26 0c0 13 5 15 5 18H41c0-3 5-5 5-18Zm8 24a5.5 5.5 0 0 0 10 0" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </Scene>
  );
}

/** The lock screen that tells you, and opens when it sees you. */
export function AlertsArt() {
  return (
    <Scene>
      <Phone x={98} y={31}>
        <rect x="7" y="7" width="110" height="224" rx="18" fill={BLUE} />
        <path d="M7 150c30-30 70-10 110-44v107a18 18 0 0 1-18 18H25a18 18 0 0 1-18-18Z" fill="#fff" fillOpacity="0.08" />
        <text x="62" y="66" textAnchor="middle" fill="#fff" fontSize="30" fontWeight="600" style={{ direction: "ltr" }}>
          9:41
        </text>
        <g stroke="#fff" strokeLinecap="round" strokeLinejoin="round">
          <path d="M40 186v-8a8 8 0 0 1 8-8h6m16 0h6a8 8 0 0 1 8 8v8m0 16v8a8 8 0 0 1-8 8h-6m-16 0h-6a8 8 0 0 1-8-8v-8" strokeWidth="4" />
          <path d="M54 186v5m16-5v5m-8-5v9h-3m-6 6c5 4.5 13 4.5 18 0" strokeWidth="3.2" />
        </g>
      </Phone>
      <g className="float-a">
        <Sheet x={50} y={112} w={196} h={46} r={15} />
        <rect x="61" y="122" width="26" height="26" rx="8" fill={RED} />
        <path d="M69 139v-5m5 5v-9m5 9v-6" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" />
        <Bar x={98} y={125} w={88} o={0.75} />
        <Bar x={98} y={139} w={122} />
      </g>
      <g className="float-b">
        <Sheet x={78} y={164} w={196} h={46} r={15} />
        <rect x="89" y="174" width="26" height="26" rx="8" fill={ORANGE} />
        <path d="m94 182 8 6 8-6m-16-1h16v12H94Z" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <Bar x={126} y={177} w={66} o={0.75} />
        <Bar x={126} y={191} w={110} />
      </g>
      <g className="float-c">
        <circle cx="250" cy="78" r="29" fill={INK} />
        <path d="M239 76a11 11 0 0 1 22 0c0 11 4 13 4 16h-30c0-3 4-5 4-16Zm7 21a4.5 4.5 0 0 0 8 0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="270" cy="58" r="10" fill={ORANGE} stroke={PAPER} strokeWidth="3" />
      </g>
    </Scene>
  );
}
