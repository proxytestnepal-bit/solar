import { HistoricalMission } from '../types/astronomy';

export const HISTORICAL_MISSIONS: HistoricalMission[] = [
  {
    id: 'sputnik-1',
    name: 'Sputnik 1',
    agency: 'Soviet Space Program',
    launchYear: 1957,
    status: 'Completed',
    targetBodyId: 'earth',
    targetSystemId: 'sol',
    targetLabel: 'Earth (Low Earth Orbit)',
    summary:
      'Humanity’s first artificial Earth satellite—a polished 58 cm aluminum sphere with four radio antennas that ushered in the Space Age.',
    keyDiscoveries: [
      'Measured upper-atmospheric density via orbital drag decay.',
      'Proved radio telemetry propagation through Earth’s ionosphere.',
    ],
    milestones: [
      { year: 'Oct 1957', event: 'Launched into elliptical low Earth orbit from Baikonur.' },
      { year: 'Jan 1958', event: 'Completed 1,440 orbits before atmospheric reentry.' },
    ],
  },
  {
    id: 'apollo-11',
    name: 'Apollo 11',
    agency: 'NASA',
    launchYear: 1969,
    status: 'Completed',
    targetBodyId: 'moon',
    targetSystemId: 'sol',
    targetLabel: 'The Moon (Sea of Tranquility)',
    summary:
      'The historic crewed lunar landing mission that placed Neil Armstrong and Buzz Aldrin on Mare Tranquillitatis while Michael Collins orbited overhead.',
    keyDiscoveries: [
      'Returned 21.5 kg of lunar basalt samples dating the Moon’s crust to ~3.7 billion years.',
      'Deployed laser retroreflectors still used today to measure Earth-Moon distance to millimeter accuracy.',
    ],
    milestones: [
      { year: 'Jul 16, 1969', event: 'Saturn V liftoff from Kennedy Space Center.' },
      { year: 'Jul 20, 1969', event: 'Lunar Module Eagle touches down at Tranquility Base.' },
      { year: 'Jul 24, 1969', event: 'Command Module Columbia splashes down safely in the Pacific.' },
    ],
  },
  {
    id: 'voyager-1',
    name: 'Voyager 1 & 2 Grand Tour',
    agency: 'NASA / JPL',
    launchYear: 1977,
    status: 'Interstellar',
    targetBodyId: 'voyager-1-craft',
    targetSystemId: 'sol',
    targetLabel: 'Outer Giants & Interstellar Space',
    summary:
      'Exploiting a once-in-176-year planetary alignment, the twin Voyager spacecraft revolutionized outer Solar System science before crossing into interstellar space.',
    keyDiscoveries: [
      'Discovered active sulfur volcanism on Io and intricate ring dynamics around Saturn.',
      'Voyager 2 executed humanity’s only flybys of Uranus (1986) and Neptune (1989).',
      'Measured the heliopause boundary where the solar wind yields to interstellar plasma.',
    ],
    milestones: [
      { year: '1979–1980', event: 'Voyager 1 flybys of Jupiter and Saturn.' },
      { year: '1990', event: 'Captured the iconic Pale Blue Dot Solar System family portrait.' },
      { year: '2012', event: 'Voyager 1 enters interstellar space beyond 121 AU.' },
    ],
  },
  {
    id: 'hubble',
    name: 'Hubble Space Telescope',
    agency: 'NASA / ESA',
    launchYear: 1990,
    status: 'Active',
    targetBodyId: 'earth',
    targetSystemId: 'sol',
    targetLabel: 'Earth Orbit (540 km)',
    summary:
      'Operating above Earth’s turbulent atmosphere for over three decades, Hubble sharpened humanity’s view of galaxies, nebulae, exoplanet transits, and cosmic expansion.',
    keyDiscoveries: [
      'Pinned down the age of the universe to 13.8 billion years via Cepheid variable stars.',
      'Revealed thousands of distant galaxies in the Hubble Ultra Deep Field.',
    ],
    milestones: [
      { year: 'Apr 1990', event: 'Deployed by Space Shuttle Discovery.' },
      { year: '1993–2009', event: 'Five astronaut servicing missions upgraded optics and sensors.' },
    ],
  },
  {
    id: 'cassini',
    name: 'Cassini-Huygens',
    agency: 'NASA / ESA / ASI',
    launchYear: 1997,
    status: 'Completed',
    targetBodyId: 'cassini-craft',
    targetSystemId: 'sol',
    targetLabel: 'Saturn, Rings, Titan & Enceladus',
    summary:
      'A 20-year flagship partnership that orbited Saturn for 13 years and landed the European Huygens probe on the frozen methane plains of Titan.',
    keyDiscoveries: [
      'Discovered hydrothermal water-ice plumes erupting from Enceladus’s south pole.',
      'Mapped liquid hydrocarbon lakes and seas across Titan’s polar regions.',
      'Revealed vertical structures and wave ripples within Saturn’s ring plane.',
    ],
    milestones: [
      { year: 'Jul 2004', event: 'Entered Saturn orbit insertion.' },
      { year: 'Jan 2005', event: 'Huygens probe landed on Titan.' },
      { year: 'Sep 2017', event: 'Grand Finale plunge into Saturn’s upper atmosphere.' },
    ],
  },
  {
    id: 'new-horizons',
    name: 'New Horizons',
    agency: 'NASA / JHUAPL',
    launchYear: 2006,
    status: 'Active',
    targetBodyId: 'neptune',
    targetSystemId: 'sol',
    targetLabel: 'Pluto & Kuiper Belt',
    summary:
      'The fastest spacecraft ever launched directly from Earth, conducting the first reconnaissance of the Pluto-Charon system and Kuiper Belt object Arrokoth.',
    keyDiscoveries: [
      'Unveiled Sputnik Planitia—a convecting nitrogen-ice glacier heart across Pluto.',
      'Revealed Arrokoth’s contact-binary architecture, validating gentle planetesimal accretion.',
    ],
    milestones: [
      { year: 'Jul 2015', event: 'Historic closest approach to Pluto at 12,500 km.' },
      { year: 'Jan 2019', event: 'Flyby of primordial Kuiper Belt world Arrokoth.' },
    ],
  },
  {
    id: 'kepler',
    name: 'Kepler Space Telescope',
    agency: 'NASA',
    launchYear: 2009,
    status: 'Completed',
    targetBodyId: 'kepler-186f',
    targetSystemId: 'kepler-186',
    targetLabel: 'Kepler-186 & Cygnus Starfield',
    summary:
      'Stared continuously at 150,000 stars in Cygnus to detect tiny transit brightness dips, proving planets outnumber stars in the Milky Way.',
    keyDiscoveries: [
      'Confirmed over 2,700 exoplanets, including the first Earth-sized habitable-zone planet Kepler-186f.',
      'Demonstrated that compact multi-planet systems around dwarf stars are common.',
    ],
    milestones: [
      { year: 'Mar 2009', event: 'Launched into an Earth-trailing heliocentric orbit.' },
      { year: 'Apr 2014', event: 'Confirmed Kepler-186f in the habitable zone.' },
      { year: 'Oct 2018', event: 'Retired after exhausting reaction-control fuel.' },
    ],
  },
  {
    id: 'curiosity',
    name: 'Mars Science Laboratory (Curiosity)',
    agency: 'NASA / JPL',
    launchYear: 2011,
    status: 'Active',
    targetBodyId: 'mars',
    targetSystemId: 'sol',
    targetLabel: 'Mars (Gale Crater & Mount Sharp)',
    summary:
      'A nuclear-powered mobile geochemistry laboratory climbing the sedimentary slopes of Mount Sharp to read billions of years of Martian climate history.',
    keyDiscoveries: [
      'Confirmed ancient freshwater lakes persisted in Gale Crater for millions of years.',
      'Detected complex organic carbon molecules and seasonal atmospheric methane spikes.',
    ],
    milestones: [
      { year: 'Aug 2012', event: 'First rocket-powered Sky Crane landing on Mars.' },
      { year: '2014–Present', event: 'Ascending Mount Sharp’s clay and sulfate rock strata.' },
    ],
  },
  {
    id: 'juno',
    name: 'Juno Polar Orbiter',
    agency: 'NASA / JPL',
    launchYear: 2011,
    status: 'Active',
    targetBodyId: 'jupiter',
    targetSystemId: 'sol',
    targetLabel: 'Jupiter & Galilean Moons',
    summary:
      'Solar-powered polar orbiter peering beneath Jupiter’s dense cloud decks using microwave radiometry and gravitational field mapping.',
    keyDiscoveries: [
      'Revealed geometric clusters of polar cyclones encircling Jupiter’s north and south poles.',
      'Showed Jupiter’s core is dilute and fuzzy rather than a compact solid sphere.',
      'Executed ultra-close flybys of Ganymede, Europa, and volcanic Io.',
    ],
    milestones: [
      { year: 'Jul 2016', event: 'Entered polar orbit around Jupiter.' },
      { year: '2023–2024', event: 'Close reconnaissance passes over Io’s lava lakes.' },
    ],
  },
  {
    id: 'parker-solar',
    name: 'Parker Solar Probe',
    agency: 'NASA / JHUAPL',
    launchYear: 2018,
    status: 'Active',
    targetBodyId: 'sun',
    targetSystemId: 'sol',
    targetLabel: 'The Sun (Solar Corona)',
    summary:
      'Protected by an 11.4 cm carbon-composite heat shield, Parker became the first spacecraft to fly directly through the Sun’s million-degree outer corona.',
    keyDiscoveries: [
      'Discovered magnetic “switchbacks” accelerating the fast solar wind.',
      'Set the human speed record above 690,000 km/h during close perihelion passes.',
    ],
    milestones: [
      { year: 'Apr 2021', event: 'Crossed the Alfvén critical surface into the solar corona.' },
      { year: 'Dec 2024', event: 'Closest perihelion within 6.1 million km of the photosphere.' },
    ],
  },
  {
    id: 'perseverance',
    name: 'Perseverance & Ingenuity',
    agency: 'NASA / JPL',
    launchYear: 2020,
    status: 'Active',
    targetBodyId: 'mars',
    targetSystemId: 'sol',
    targetLabel: 'Mars (Jezero Crater Delta)',
    summary:
      'Astrobiology rover exploring an ancient Martian river delta, sealing rock cores for future return, and deploying Ingenuity—the first powered aircraft on another world.',
    keyDiscoveries: [
      'Ingenuity completed 72 autonomous flights in Mars’s ultra-thin 1% atmosphere.',
      'MOXIE instrument successfully generated breathable oxygen directly from Martian CO₂.',
    ],
    milestones: [
      { year: 'Feb 2021', event: 'Precision autonomous landing in Jezero Crater.' },
      { year: 'Apr 2021', event: 'Ingenuity achieves first powered flight on another planet.' },
    ],
  },
  {
    id: 'jwst',
    name: 'James Webb Space Telescope',
    agency: 'NASA / ESA / CSA',
    launchYear: 2021,
    status: 'Active',
    targetBodyId: 'jwst',
    targetSystemId: 'sol',
    targetLabel: 'Sun-Earth L2 & Deep Cosmos',
    summary:
      'The largest and most sensitive infrared observatory ever flown, unveiling the earliest galaxies, star-forming nurseries, and exoplanet atmospheric spectra.',
    keyDiscoveries: [
      'Detected luminous galaxies formed less than 300 million years after the Big Bang.',
      'Measured thermal emission and chemical absorption lines across TRAPPIST-1 and distant gas giants.',
    ],
    milestones: [
      { year: 'Dec 2021', event: 'Precision Ariane 5 launch extending fuel life past 20 years.' },
      { year: 'Jul 2022', event: 'First Deep Field and exoplanet spectrum released to the public.' },
    ],
  },
];
