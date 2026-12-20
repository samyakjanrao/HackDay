import './InvestigatorScene.css';

/**
 * Theme-native editorial flat-vector illustration of an investigator examining evidence.
 * Pure inline SVG, zero hardcoded colors, zero <text>, zero external assets, aria-hidden.
 */
export default function InvestigatorScene() {
  return (
    <svg
      className="inv-scene"
      viewBox="0 0 720 900"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="inv-beam-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" className="inv-scene__beam-stop-top" />
          <stop offset="100%" className="inv-scene__beam-stop-bot" />
        </linearGradient>
      </defs>

      {/* 1. Arch Backdrop + Horizon */}
      <g>
        <path
          className="inv-scene__arch-outer"
          d="M 100 760 L 100 380 A 260 260 0 0 1 620 380 L 620 760 Z"
        />
        <path
          className="inv-scene__arch-main"
          d="M 130 750 L 130 380 A 230 230 0 0 1 590 380 L 590 750 Z"
        />
        <line x1="-120" y1="760" x2="840" y2="760" className="inv-scene__horizon" />
      </g>

      {/* 2. Pendant Lamp + Soft Cobalt Beam */}
      <g>
        <line x1="520" y1="-40" x2="520" y2="120" className="inv-scene__cord" />
        <polygon
          points="486,150 554,150 640,640 330,640"
          fill="url(#inv-beam-grad)"
          className="inv-scene__beam"
        />
        <path
          d="M 483 148 A 37 32 0 0 1 557 148 Z"
          className="inv-scene__lamp-dome"
        />
        <ellipse cx="478" cy="640" rx="112" ry="9" className="inv-scene__beam-pool" />
      </g>

      {/* 3. Scattered Evidence Nodes (graph echo) */}
      <g>
        <circle cx="152" cy="244" r="6" className="inv-scene__node-accent inv-scene__drift-1" />
        <rect
          x="592"
          y="214"
          width="12"
          height="12"
          rx="3"
          className="inv-scene__node-muted inv-scene__drift-2"
        />
        <circle cx="114" cy="566" r="5" className="inv-scene__node-ring inv-scene__drift-3" />
        <circle cx="626" cy="496" r="7" className="inv-scene__node-accent inv-scene__drift-2" />
        <rect
          x="236"
          y="164"
          width="10"
          height="10"
          rx="2.5"
          className="inv-scene__node-ring inv-scene__drift-1"
        />
        <circle cx="448" cy="186" r="4" className="inv-scene__node-muted inv-scene__drift-3" />
      </g>

      {/* 4. Floating Case Sheets + Evidence Thread */}
      <g>
        {/* Sheet A (back-left, -5deg) */}
        <g className="inv-scene__sheet-a">
          <g transform="translate(118, 330) rotate(-5)">
            <rect x="6" y="8" width="150" height="200" rx="12" className="inv-scene__sheet-shadow" />
            <rect width="150" height="200" rx="12" className="inv-scene__sheet-body" />
            <rect x="20" y="34" width="64" height="6" rx="3" className="inv-scene__bar" />
            <rect x="20" y="54" width="110" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="20" y="70" width="92" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="20" y="86" width="104" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="20" y="114" width="76" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="20" y="130" width="108" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="20" y="158" width="46" height="6" rx="3" className="inv-scene__bar" />
            <circle cx="75" cy="10" r="5" className="inv-scene__pin" />
          </g>
        </g>

        {/* Sheet B (center focal sheet, +3deg) */}
        <g className="inv-scene__sheet-b">
          <g transform="translate(300, 210) rotate(3)">
            <rect x="7" y="9" width="164" height="216" rx="12" className="inv-scene__sheet-shadow" />
            <rect width="164" height="216" rx="12" className="inv-scene__sheet-body" />
            <rect x="22" y="36" width="72" height="6" rx="3" className="inv-scene__bar" />
            <rect x="22" y="58" width="120" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="22" y="74" width="96" height="6" rx="3" className="inv-scene__bar-soft" />
            {/* Highlighted line + [1] citation chip */}
            <rect x="18" y="94" width="128" height="24" rx="7" className="inv-scene__highlight-strip" />
            <rect x="24" y="103" width="82" height="6" rx="3" className="inv-scene__bar-accent" />
            <rect x="114" y="98" width="26" height="16" rx="6" className="inv-scene__cite-chip" />
            <path d="M 124.5 103.5 L 127 101.8 L 127 110.2" className="inv-scene__cite-one" />
            <rect x="22" y="134" width="118" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="22" y="150" width="84" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="22" y="166" width="108" height="6" rx="3" className="inv-scene__bar-soft" />
            <rect x="22" y="188" width="52" height="6" rx="3" className="inv-scene__bar" />
            <circle cx="82" cy="10" r="5" className="inv-scene__pin" />
          </g>
        </g>

        {/* Sheet C (right, +7deg, tiny bar-chart motif) */}
        <g className="inv-scene__sheet-c">
          <g transform="translate(512, 270) rotate(7)">
            <rect x="6" y="8" width="140" height="184" rx="12" className="inv-scene__sheet-shadow" />
            <rect width="140" height="184" rx="12" className="inv-scene__sheet-body" />
            <rect x="20" y="34" width="58" height="6" rx="3" className="inv-scene__bar" />
            <rect x="20" y="54" width="96" height="6" rx="3" className="inv-scene__bar-soft" />
            {/* Tiny 4-bar chart motif */}
            <rect x="24" y="114" width="14" height="34" rx="4" className="inv-scene__bar-accent" opacity="0.45" />
            <rect x="46" y="96" width="14" height="52" rx="4" className="inv-scene__bar-accent" opacity="0.7" />
            <rect x="68" y="82" width="14" height="66" rx="4" className="inv-scene__bar-accent" opacity="0.95" />
            <rect x="90" y="106" width="14" height="42" rx="4" className="inv-scene__bar-accent" opacity="0.6" />
            <rect x="20" y="160" width="84" height="6" rx="3" className="inv-scene__bar-soft" />
            <circle cx="70" cy="10" r="5" className="inv-scene__pin" />
          </g>
        </g>

        {/* Dashed Evidence Thread arcing A -> B -> C -> Lens */}
        <path
          d="M 193 334 C 235 232, 305 212, 381 224 C 456 236, 514 248, 581 288 C 602 368, 558 468, 496 522"
          className="inv-scene__thread"
        />
      </g>

      {/* 5. Desk Slab & Front Drawer Panel */}
      <g>
        <rect x="86" y="654" width="548" height="106" rx="4" className="inv-scene__desk-front" />
        <line x1="270" y1="674" x2="270" y2="740" className="inv-scene__desk-line" />
        <line x1="450" y1="674" x2="450" y2="740" className="inv-scene__desk-line" />
        <rect x="70" y="640" width="580" height="14" rx="7" className="inv-scene__desk-top" />
      </g>

      {/* 5b. Forensic Evidence Details (markers, tags, photo card, excerpt, bag, dotted constellation) */}
      <g>
        {/* Dotted evidence constellation linking markers / photo card / clue */}
        <path
          d="M 136 620 Q 178 525 224 494 M 508 624 Q 558 552 604 510 M 224 494 Q 320 458 430 490"
          className="inv-scene__constellation"
        />
        <circle cx="136" cy="620" r="3.5" className="inv-scene__node-accent" />
        <circle cx="224" cy="494" r="4" className="inv-scene__node-muted" />
        <circle cx="508" cy="624" r="3.5" className="inv-scene__node-accent" />
        <circle cx="604" cy="510" r="4.5" className="inv-scene__node-ring" />

        {/* Numbered Evidence Tent Markers (01, 02, 03 as stroked paths, no <text>) */}
        {/* Marker 01 — left desk edge */}
        <g transform="translate(116, 610)" opacity="0.9">
          <path d="M 4 30 L 14 2 L 24 30 Z" className="inv-scene__marker-body" />
          <path d="M 12.2 18 L 14.5 16.2 L 14.5 24" className="inv-scene__marker-num" />
        </g>
        {/* Marker 02 — right desk edge */}
        <g transform="translate(526, 610)" opacity="0.88">
          <path d="M 4 30 L 14 2 L 24 30 Z" className="inv-scene__marker-body" />
          <path d="M 11.5 18.2 C 11.5 15.8 16.5 15.8 16.5 18.2 C 16.5 20.5 11.5 21.8 11.5 24 L 16.8 24" className="inv-scene__marker-num" />
        </g>
        {/* Marker 03 — floor beside desk */}
        <g transform="translate(580, 730)" opacity="0.78">
          <path d="M 4 30 L 14 2 L 24 30 Z" className="inv-scene__marker-body" />
          <path d="M 11.6 17 C 14.8 16 16.8 17.6 16.2 19.6 C 15.8 20.5 14 20.5 14 20.5 C 16.2 20.8 16.8 23.6 14 24.4 C 12.4 24.6 11.4 23.8 11.4 23.2" className="inv-scene__marker-num" />
        </g>

        {/* Evidence Bag / Envelope lying on right desk */}
        <g transform="translate(566, 598)" opacity="0.88">
          <rect width="64" height="42" rx="6" className="inv-scene__sheet-body" />
          <rect x="0" y="0" width="64" height="8" rx="3" className="inv-scene__bag-strip" />
          <path d="M 4 14 L 32 28 L 60 14" fill="none" stroke="var(--border-strong)" strokeWidth="1" />
        </g>

        {/* Photo Frame Evidence Card (landscape motif, -4deg) */}
        <g className="inv-scene__detail-a">
          <g transform="translate(158, 456) rotate(-4)" opacity="0.88">
            <rect width="92" height="72" rx="8" className="inv-scene__sheet-body" />
            <rect x="8" y="8" width="76" height="44" rx="4" className="inv-scene__photo-sky" />
            <path d="M 8 52 L 32 30 L 50 44 L 66 32 L 84 52 Z" className="inv-scene__photo-hill" />
            <circle cx="64" cy="21" r="6" className="inv-scene__photo-sun" />
            <rect x="12" y="59" width="44" height="4" rx="2" className="inv-scene__bar-soft" />
          </g>
        </g>

        {/* Hanging Evidence Tag 1 (under Sheet A) */}
        <g className="inv-scene__detail-b">
          <path d="M 140 532 Q 134 548 136 560" className="inv-scene__tag-string" />
          <g transform="translate(119, 558) rotate(-6)" opacity="0.85">
            <rect width="34" height="20" rx="6" className="inv-scene__tag-body" />
            <circle cx="6" cy="10" r="2" className="inv-scene__tag-hole" />
            <rect x="12" y="6.5" width="14" height="2.5" rx="1.2" className="inv-scene__bar" />
            <rect x="12" y="11.5" width="10" height="2.5" rx="1.2" className="inv-scene__bar-soft" />
            <circle cx="29" cy="4" r="2.2" className="inv-scene__pin" />
          </g>
        </g>

        {/* Hanging Evidence Tag 2 (under Sheet C) */}
        <g className="inv-scene__detail-c">
          <path d="M 604 456 Q 608 472 604 484" className="inv-scene__tag-string" />
          <g transform="translate(587, 482) rotate(5)" opacity="0.8">
            <rect width="34" height="20" rx="6" className="inv-scene__tag-body" />
            <circle cx="6" cy="10" r="2" className="inv-scene__tag-hole" />
            <rect x="12" y="6.5" width="16" height="2.5" rx="1.2" className="inv-scene__bar" />
            <rect x="12" y="11.5" width="11" height="2.5" rx="1.2" className="inv-scene__bar-soft" />
          </g>
        </g>

        {/* Mini Excerpt Inspection Card near Sheet B */}
        <g className="inv-scene__detail-a">
          <g transform="translate(422, 466) rotate(-2)" opacity="0.84">
            <rect width="84" height="46" rx="8" className="inv-scene__sheet-body" />
            <rect x="10" y="13" width="44" height="4.5" rx="2" className="inv-scene__bar-soft" />
            <rect x="10" y="22" width="52" height="5" rx="2.5" className="inv-scene__mag-clue" />
            <rect x="10" y="32" width="32" height="4" rx="2" className="inv-scene__bar-soft" />
            <circle cx="62" cy="24" r="14" className="inv-scene__mini-lens" />
          </g>
        </g>
      </g>

      {/* 6. Investigator Figure (calm, three-quarter view leaning toward lens) */}
      <g className="inv-scene__figure">
        {/* Back arm resting toward desk */}
        <path
          d="M 332 420 Q 378 468 418 522 Q 426 534 414 540 Q 402 544 392 532 Q 350 482 316 444 Z"
          className="inv-scene__arm-back"
        />

        {/* Legs */}
        <path
          d="M 272 548 L 246 750 L 284 750 L 308 552 Z"
          className="inv-scene__legs"
        />
        <path
          d="M 314 550 L 318 750 L 354 750 L 344 548 Z"
          className="inv-scene__legs"
        />
        {/* Shoes */}
        <rect x="234" y="746" width="52" height="14" rx="7" className="inv-scene__shoe" />
        <rect x="312" y="746" width="52" height="14" rx="7" className="inv-scene__shoe" />

        {/* Long leaning coat torso */}
        <path
          d="M 288 394 C 318 378, 356 384, 366 418 L 372 562 C 372 580, 356 592, 334 592 L 258 588 C 242 588, 234 574, 238 558 L 268 424 C 272 408, 278 400, 288 394 Z"
          className="inv-scene__coat"
        />
        <line x1="336" y1="414" x2="322" y2="516" className="inv-scene__lapel" />
        <circle cx="327" cy="492" r="3.5" className="inv-scene__button" />

        {/* Cobalt collar / scarf accent */}
        <path
          d="M 318 386 Q 344 374 366 388 Q 372 402 356 410 Q 332 418 316 404 Z"
          className="inv-scene__collar"
        />

        {/* Head (plain geometric shape + hair cap, no facial features) */}
        <circle cx="372" cy="352" r="27" className="inv-scene__head" />
        <path
          d="M 345 352 A 27 27 0 0 1 394 335 C 384 342, 368 340, 356 352 C 352 356, 349 362, 348 366 A 27 27 0 0 1 345 352 Z"
          className="inv-scene__hair"
        />
        <circle cx="352" cy="356" r="3" className="inv-scene__ear" />

        {/* Front arm bent toward magnifier */}
        <path
          d="M 314 422 C 304 456, 326 496, 360 518 L 418 548 C 428 554, 424 570, 412 568 L 348 542 C 306 518, 280 468, 290 418 Z"
          className="inv-scene__coat"
        />
        <circle cx="418" cy="560" r="10" className="inv-scene__hand" />

        {/* Magnifier + clue line underneath lens */}
        <line x1="418" y1="560" x2="452" y2="594" className="inv-scene__mag-handle" />
        <circle cx="468" cy="560" r="42" className="inv-scene__mag-lens" />
        <rect x="444" y="553" width="46" height="6" rx="3" className="inv-scene__mag-clue" />
        <rect x="444" y="566" width="30" height="5" rx="2.5" className="inv-scene__mag-clue-sub" />
        <path
          d="M 442 544 A 30 30 0 0 1 468 530"
          className="inv-scene__mag-glint"
        />
      </g>
    </svg>
  );
}
