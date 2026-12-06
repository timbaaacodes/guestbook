/**
 * js/seed.js
 * Friends & Family Munich Edition seed data:
 * - Updated Munich & food questionnaire
 * - Curated House Lore secrets (e.g. Sascha & the espresso martini)
 * - Multi-photo entries (all live immediately, no approval queue)
 */
(function (global) {
  'use strict';

  const Guestbook = (global.Guestbook = global.Guestbook || {});

  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function daysAgo(n) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return d;
  }

  function makeSvgPhoto({ bgTop, bgBottom, accent, title, subtitle, scene }) {
    const scenes = {
      martini: `
        <circle cx="320" cy="145" r="78" fill="#FDE68A" opacity="0.28"/>
        <path d="M210 155 L430 155 L332 275 L332 370 L392 385 L248 385 L308 370 L308 275 Z" fill="#1F1612"/>
        <path d="M228 168 L412 168 L320 264 Z" fill="#4A2C1D"/>
        <ellipse cx="320" cy="168" rx="92" ry="14" fill="#E8D2B5"/>
        <ellipse cx="305" cy="166" rx="10" ry="6" fill="#2A160C" transform="rotate(-18 305 166)"/>
        <ellipse cx="325" cy="169" rx="10" ry="6" fill="#2A160C" transform="rotate(14 325 169)"/>
        <ellipse cx="338" cy="164" rx="9" ry="5" fill="#2A160C" transform="rotate(-8 338 164)"/>
      `,
      pretzel: `
        <circle cx="490" cy="110" r="46" fill="#FDE047" opacity="0.7"/>
        <rect x="110" y="255" width="420" height="120" rx="22" fill="#FFFDF9" opacity="0.75"/>
        <path d="M225 265 C195 205 265 155 320 205 C375 155 445 205 415 265 C385 315 255 315 225 265 Z" fill="none" stroke="#B45309" stroke-width="26" stroke-linecap="round"/>
        <path d="M265 212 L375 278 M375 212 L265 278" stroke="#92400E" stroke-width="20" stroke-linecap="round"/>
        <circle cx="290" cy="192" r="4" fill="#FFFFFF"/>
        <circle cx="348" cy="196" r="4" fill="#FFFFFF"/>
        <circle cx="318" cy="286" r="4" fill="#FFFFFF"/>
      `,
      pasta: `
        <circle cx="320" cy="115" r="56" fill="#FDBA74" opacity="0.85"/>
        <ellipse cx="320" cy="310" rx="145" ry="52" fill="#FFFDF9"/>
        <ellipse cx="320" cy="306" rx="112" ry="34" fill="#F59E0B" opacity="0.85"/>
        <path d="M235 302 Q275 276 320 300 T405 298" stroke="#D95D39" stroke-width="8" fill="none" stroke-linecap="round"/>
        <circle cx="290" cy="296" r="10" fill="#B91C1C"/>
        <circle cx="348" cy="306" r="9" fill="#15803D"/>
        <rect x="475" y="195" width="38" height="115" rx="10" fill="#1E3A2F"/>
      `,
      espresso: `
        <rect x="75" y="95" width="490" height="295" rx="22" fill="#FFFDF9" opacity="0.55"/>
        <rect x="200" y="210" width="140" height="110" rx="18" fill="#FFFFFF"/>
        <path d="M340 232 C374 232 374 294 340 294" stroke="#FFFFFF" stroke-width="14" fill="none" stroke-linecap="round"/>
        <ellipse cx="270" cy="212" rx="64" ry="15" fill="#4B2E1E"/>
        <path d="M242 172 Q232 145 252 126" stroke="#FFFFFF" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.8"/>
        <path d="M375 308 C395 258 455 258 475 308 Z" fill="#D97706"/>
      `,
      boardgame: `
        <rect x="130" y="135" width="380" height="230" rx="18" fill="#1F2937" opacity="0.92"/>
        <rect x="155" y="158" width="150" height="184" rx="10" fill="#FDE68A" opacity="0.9"/>
        <rect x="325" y="158" width="160" height="86" rx="10" fill="#FCA5A5" opacity="0.9"/>
        <rect x="325" y="256" width="160" height="86" rx="10" fill="#A7F3D0" opacity="0.9"/>
        <rect x="205" y="220" width="54" height="54" rx="12" fill="#FFFFFF" transform="rotate(-12 232 247)"/>
        <circle cx="232" cy="247" r="5" fill="#18181B"/>
      `,
      plants: `
        <circle cx="500" cy="110" r="44" fill="#FEF08A" opacity="0.85"/>
        <path d="M220 320 L255 235 L385 235 L420 320 Z" fill="#D95D39"/>
        <path d="M320 220 C290 155 230 140 205 170 C240 190 278 205 320 220 Z" fill="#256D4D"/>
        <path d="M320 220 C350 145 415 135 445 168 C405 190 362 205 320 220 Z" fill="#2E8B57"/>
      `
    };

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bgTop}"/>
            <stop offset="100%" stop-color="${bgBottom}"/>
          </linearGradient>
        </defs>
        <rect width="640" height="480" fill="url(#g)"/>
        ${scenes[scene] || scenes.pasta}
        <rect x="28" y="28" width="584" height="424" rx="20" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2"/>
        <g transform="translate(36, 396)">
          <rect x="0" y="-12" width="335" height="58" rx="14" fill="rgba(24,24,27,0.7)"/>
          <text x="16" y="14" fill="#FFFFFF" font-family="system-ui, -apple-system, sans-serif" font-size="18" font-weight="700">${title}</text>
          <text x="16" y="35" fill="${accent}" font-family="ui-monospace, monospace" font-size="12" font-weight="600">${subtitle}</text>
        </g>
      </svg>
    `.trim();

    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  }

  const PHOTO_PRESETS = [
    {
      id: 'preset-martini',
      label: 'Espresso Martini Hour',
      url: makeSvgPhoto({
        bgTop: '#2E2522',
        bgBottom: '#57433A',
        accent: '#FDBA74',
        title: 'Shaken Espresso Martini',
        subtitle: 'HOME BAR · 22:15',
        scene: 'martini'
      })
    },
    {
      id: 'preset-pretzel',
      label: 'Munich Brezn & Butter',
      url: makeSvgPhoto({
        bgTop: '#DBEAFE',
        bgBottom: '#BFDBFE',
        accent: '#FDE047',
        title: 'Sunday Munich Bakery Run',
        subtitle: 'GLOCKENBACH · 09:30',
        scene: 'pretzel'
      })
    },
    {
      id: 'preset-pasta',
      label: 'Midnight Carbonara',
      url: makeSvgPhoto({
        bgTop: '#FDE6D4',
        bgBottom: '#E9C4A6',
        accent: '#FDBA74',
        title: 'Midnight Carbonara Incident',
        subtitle: 'KITCHEN · 23:40',
        scene: 'pasta'
      })
    },
    {
      id: 'preset-espresso',
      label: 'Morning Espresso',
      url: makeSvgPhoto({
        bgTop: '#E4EDE5',
        bgBottom: '#C7DACB',
        accent: '#A7F3D0',
        title: 'Double Shot Recovery',
        subtitle: 'BALCONY · 09:15',
        scene: 'espresso'
      })
    },
    {
      id: 'preset-boardgame',
      label: '2AM Board Game Truce',
      url: makeSvgPhoto({
        bgTop: '#E5E7EB',
        bgBottom: '#CBD5E1',
        accent: '#FCA5A5',
        title: 'Boardwalk Bankruptcy',
        subtitle: 'LIVING ROOM · 01:55',
        scene: 'boardgame'
      })
    },
    {
      id: 'preset-plants',
      label: 'Sunroom Monstera',
      url: makeSvgPhoto({
        bgTop: '#FEF3C7',
        bgBottom: '#E7DFC6',
        accent: '#FDE68A',
        title: 'Certified Plant Sitter',
        subtitle: 'SUNROOM · 14:20',
        scene: 'plants'
      })
    }
  ];

  const DEFAULT_SETTINGS = {
    guestPin: '1234',
    hostPin: '9999',
    guestbookTitle: 'The Munich House Guestbook',
    welcomeMessage:
      'Friends, family, Munich food discoveries, and Polaroids pinned straight to the wallbook.'
  };

  const DEFAULT_QUESTIONS = [
    {
      id: 'q-munich-move',
      label: 'Before leaving: Would you now move to Munich?',
      placeholder: 'Optional hot take on Munich life...',
      type: 'rating',
      options: ['Pack my bags, yes!', 'Only for beer gardens', 'Visiting is safer'],
      active: true,
      order: 1
    },
    {
      id: 'q-food-rec',
      label: 'What food did you like the most and would recommend to fellow friends?',
      placeholder: 'Favorite spot, dish, bakery, or secret late-night snack...',
      type: 'textarea',
      active: true,
      order: 2
    },
    {
      id: 'q-hospitality',
      label: "Rate the host's hospitality (1-5 stars + excuse)",
      placeholder: 'e.g. "5★ — Came for a weekend, stayed for the espresso martinis"',
      type: 'rating',
      active: true,
      order: 3
    },
    {
      id: 'q-memory',
      label: 'Best memory from this stay',
      placeholder: 'The moment that belongs in the house history...',
      type: 'textarea',
      active: true,
      order: 4
    },
    {
      id: 'q-casualty',
      label: 'One thing you accidentally broke or ate all of',
      placeholder: 'Confess now while the fridge is still full',
      type: 'text',
      active: true,
      order: 5
    }
  ];

  const DEFAULT_LORE = [
    {
      id: 'lore-sascha',
      emoji: '🍸',
      title: 'Sascha & the Espresso Martini',
      note: 'Sascha loves the house espresso martini — double shot, cold coupe, zero compromises.'
    },
    {
      id: 'lore-brezn',
      emoji: '🥨',
      title: 'Sunday Bakery Rule',
      note: 'Hit the corner Bäckerei before 10:00 AM for warm Brezn before the neighborhood clears them out.'
    },
    {
      id: 'lore-isar',
      emoji: '🌊',
      title: 'Isar Sunset Walk',
      note: 'Best post-dinner reset: walk down to the Isar bridge with a Spezi or road beer.'
    },
    {
      id: 'lore-monstera',
      emoji: '🌿',
      title: 'Balcony Monstera',
      note: 'Thrives on dramatic compliments and keeping the blinds open during rainy mornings.'
    }
  ];

  function createSeedEntries() {
    return [
      {
        id: 'entry-sascha',
        guestName: 'Sascha',
        startDate: toIsoDate(daysAgo(9)),
        endDate: toIsoDate(daysAgo(7)),
        photos: [PHOTO_PRESETS[0].url, PHOTO_PRESETS[1].url],
        photoUrl: PHOTO_PRESETS[0].url,
        answers: [
          {
            questionId: 'q-munich-move',
            questionText: 'Before leaving: Would you now move to Munich?',
            answer: 'Pack my bags, yes! — Especially if this apartment includes bar service.'
          },
          {
            questionId: 'q-food-rec',
            questionText: 'What food did you like the most and would recommend to fellow friends?',
            answer:
              'Crispy Schweinshaxe at Augustiner Bräustuben + fresh Obatzda with warm pretzels from Viktualienmarkt.'
          },
          {
            questionId: 'q-hospitality',
            questionText: "Rate the host's hospitality (1-5 stars + excuse)",
            answer: '5★ — Shook three rounds of espresso martinis with genuine crema.'
          },
          {
            questionId: 'q-memory',
            questionText: 'Best memory from this stay',
            answer: 'Late-night espresso martini tasting on the balcony followed by Sunday morning pretzels.'
          }
        ],
        status: 'approved',
        reactions: { heart: 9, laugh: 4, cheers: 8 },
        createdAt: daysAgo(7).toISOString()
      },
      {
        id: 'entry-maya-leo',
        guestName: 'Maya & Leo',
        startDate: toIsoDate(daysAgo(5)),
        endDate: toIsoDate(daysAgo(3)),
        photos: [PHOTO_PRESETS[2].url, PHOTO_PRESETS[5].url],
        photoUrl: PHOTO_PRESETS[2].url,
        answers: [
          {
            questionId: 'q-munich-move',
            questionText: 'Before leaving: Would you now move to Munich?',
            answer: 'Only for beer gardens'
          },
          {
            questionId: 'q-food-rec',
            questionText: 'What food did you like the most and would recommend to fellow friends?',
            answer:
              'Kaiserschmarrn at Königlicher Hirschgarten and pistachio Franzbrötchen around the corner!'
          },
          {
            questionId: 'q-hospitality',
            questionText: "Rate the host's hospitality (1-5 stars + excuse)",
            answer: '5★ — Fresh towels AND emergency midnight garlic bread.'
          },
          {
            questionId: 'q-casualty',
            questionText: 'One thing you accidentally broke or ate all of',
            answer: 'The entire emergency jar of pistachio cream. Zero regrets.'
          }
        ],
        status: 'approved',
        reactions: { heart: 7, laugh: 5, cheers: 4 },
        createdAt: daysAgo(3).toISOString()
      },
      {
        id: 'entry-sam-priya',
        guestName: 'Sam, Priya & Tofu',
        startDate: toIsoDate(daysAgo(2)),
        endDate: toIsoDate(daysAgo(0)),
        photos: [PHOTO_PRESETS[4].url, PHOTO_PRESETS[3].url],
        photoUrl: PHOTO_PRESETS[4].url,
        answers: [
          {
            questionId: 'q-munich-move',
            questionText: 'Before leaving: Would you now move to Munich?',
            answer: 'Pack my bags, yes! — Already browsing flats near the Isar.'
          },
          {
            questionId: 'q-food-rec',
            questionText: 'What food did you like the most and would recommend to fellow friends?',
            answer:
              'Ramen at Takumi on Saturday night and a giant Weisswurst breakfast before noon.'
          },
          {
            questionId: 'q-hospitality',
            questionText: "Rate the host's hospitality (1-5 stars + excuse)",
            answer: '4★ — Docked one star for ruthless 2AM board-game tactics.'
          },
          {
            questionId: 'q-memory',
            questionText: 'Best memory from this stay',
            answer: 'Morning espresso in the sun while Tofu guarded the pretzel bag.'
          }
        ],
        status: 'approved',
        reactions: { heart: 11, laugh: 9, cheers: 6 },
        createdAt: daysAgo(0).toISOString()
      }
    ];
  }

  Guestbook.Seed = {
    PHOTO_PRESETS,
    DEFAULT_SETTINGS,
    DEFAULT_QUESTIONS,
    DEFAULT_LORE,
    createSeedEntries,
    toIsoDate
  };
})(window);
