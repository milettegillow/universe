// All words shown in Universe, plus the physical data that drives each body.
// Real values (km, AU, days, light years) are used for the distance text and for relative motion.
// Display sizes and orbit radii in the solar system are compressed for beauty.

export const SCALE_LINES = {
  solar: 'Sunlight takes over four hours to reach Neptune.',
  stars: 'We have found more than 6,000 planets around other stars.',
  galaxy: 'At least 100 billion stars. One of them is ours.',
  galaxies: 'Each one holds millions or billions of suns.',
  web: 'This is as far as light has had time to reach us.',
};

const s = (place, temp, line) => ({ place, temp, line });

// Solar system. a: semi-major axis (AU) for planets, km for moons. P: orbital period (days).
// R: radius (km). rot: sidereal rotation (hours, negative is retrograde). tilt: axial tilt (degrees).
// L0: mean longitude at J2000 (degrees). inc/node: orbital inclination and ascending node (degrees).
export const SOLAR = [
  {
    id: 'sun', name: 'Sun', kind: 'sun', R: 695700, rot: 609.1, tilt: 7.25, tex: 'sun',
    line: 'The light reaching you now left here eight minutes ago.',
    stops: [
      s('The corona', 'Over 1,000,000°C', 'Far hotter than the surface below. Nobody is quite sure why.'),
      s('The surface', '5,500°C', 'Not ground, just gas too bright to see through.'),
      s('100,000 km down', 'Around 1,000,000°C', 'Everything here is rising or sinking, like water in a boiling pan.'),
      s('Halfway down', 'Around 4,000,000°C', 'Light can take over 100,000 years to find its way out.'),
      s('The core', '15,000,000°C', 'Hydrogen is becoming helium. This is where sunlight begins.'),
    ],
    facts: ['More than a million Earths would fit inside.', 'The equator turns in about 25 days, the poles in about 35.'],
    fall: 'sun',
  },
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', a: 0.387, P: 87.969, L0: 252.25, inc: 7.0, node: 48.3,
    R: 2439.7, rot: 1407.6, tilt: 0.03, tex: 'mercury',
    line: 'The smallest planet, and the fastest.',
    stops: [
      s('100 km up', 'No air to measure', 'Nothing slows you down.'),
      s('The day side', '430°C', 'The Sun looks up to three times wider than it does at home.'),
      s('The night side', '-180°C', 'With no air to hold the heat, it all escapes into space.'),
    ],
    facts: ["One day here lasts two years. Mercury's years, that is.", 'A year takes 88 Earth days.'],
    fall: 'mercury',
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', a: 0.723, P: 224.701, L0: 181.98, inc: 3.39, node: 76.7,
    R: 6051.8, rot: -5832.5, tilt: 177.4, tex: 'venus', atmo: [1.0, 0.82, 0.55], atmoStrength: 1.2,
    line: 'It may once have had an ocean. Now the clouds are sulphuric acid.',
    stops: [
      s('70 km up', '-40°C', 'You drop into clouds of sulphuric acid.'),
      s('55 km up', '27°C', 'For a moment it is a warm day on Earth. You still cannot breathe.'),
      s('30 km up', '220°C', 'The clouds are above you now. Everything below is orange.'),
      s('The ground', '465°C', 'Hot enough to melt lead, with the pressure of 900 metres of ocean.'),
    ],
    facts: ['The Sun rises in the west.', 'Sunrise to sunrise takes 117 Earth days.', 'Venus takes longer to spin once than to go round the Sun.'],
    fall: 'venus',
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', a: 1.0, P: 365.256, L0: 100.46, inc: 0, node: 0,
    R: 6371, rot: 23.934, tilt: 23.44, tex: 'earth', atmo: [0.42, 0.66, 1.0], atmoStrength: 1.0,
    line: 'The only world we know is alive.',
    stops: [
      s('400 km up', 'The height of the space station', 'Sixteen sunrises a day.'),
      s('11 km up', '-55°C', 'The highest most people will ever go.'),
      s('2 km up', '2°C', 'Cloud, and the first smell of rain.'),
      s('The ground', '15°C', 'Everyone you have ever met is here.'),
    ],
    facts: ["A day was only about 22 hours long 400 million years ago, when the first animals crawled onto land.", 'You are moving round the Sun at 30 km a second.'],
    fall: 'earth',
  },
  {
    id: 'moon', name: 'Moon', kind: 'moon', parent: 'earth', a: 384400, P: 27.322, R: 1737.4, rot: 655.7, tilt: 6.7,
    tex: 'moon', local: 3.4, phase0: 40,
    line: 'The only other world people have walked on.',
    stops: [
      s('100 km up', 'No air to measure', 'Silence, all the way down.'),
      s('The surface, by day', '120°C', 'The sky is black at noon.'),
      s('The surface, by night', '-130°C', 'From this side, Earth never sets.'),
    ],
    facts: ['Sunrise to sunrise takes 29.5 Earth days.', 'The footprints could last for millions of years.'],
    fall: 'moon',
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', a: 1.524, P: 686.98, L0: 355.45, inc: 1.85, node: 49.6,
    R: 3389.5, rot: 24.623, tilt: 25.19, tex: 'mars', atmo: [1.0, 0.62, 0.42], atmoStrength: 0.45,
    line: 'It once had rivers. Now it is a desert.',
    life: 'It had rivers and lakes for millions of years. If anything lived there, the traces may still be in the rock.',
    stops: [
      s('100 km up', '-130°C', 'The sky begins, barely.'),
      s('20 km up', '-80°C', 'Fine dust, the colour of rust.'),
      s('The delta', '-60°C', 'Over three billion years ago, a river ran into a lake here.'),
    ],
    facts: ['A day lasts 24 hours and 39 minutes.', 'Sunsets here are blue.'],
    fall: 'mars',
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', a: 5.203, P: 4332.59, L0: 34.40, inc: 1.3, node: 100.5,
    R: 69911, rot: 9.925, tilt: 3.13, tex: 'jupiter', atmo: [1.0, 0.86, 0.7], atmoStrength: 0.35,
    line: 'Heavier than all the other planets put together.',
    stops: [
      s('The cloud tops', '-145°C', 'Ammonia clouds, racing past at hundreds of kilometres an hour.'),
      s('70 km down', '0°C', 'Water clouds, and enormous lightning.'),
      s('150 km down', '150°C', 'A NASA probe got about this far in 1995, then fell silent.'),
      s('Far below', 'Thousands of degrees', 'Hydrogen, crushed until it becomes liquid metal.'),
    ],
    facts: ['A day lasts less than 10 hours.', 'The Great Red Spot is wider than Earth.'],
    fall: 'jupiter',
  },
  {
    id: 'io', name: 'Io', kind: 'moon', parent: 'jupiter', a: 421700, P: 1.769, R: 1821.6, rot: 42.46, tilt: 0,
    tex: 'io', local: 6.2, phase0: 10,
    line: 'The most volcanic place we know.',
    stops: [
      s('300 km up', 'A plume of sulphur', 'The volcanoes reach this high.'),
      s('The plains', '-130°C', 'Sulphur frost in yellow, orange and white.'),
      s('The lava lake', 'Over 1,000°C', "Jupiter's pull bends the whole moon until its insides melt."),
    ],
    facts: ['About 400 active volcanoes.', 'Io goes round Jupiter in 42 hours.'],
    fall: 'io',
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', parent: 'jupiter', a: 671034, P: 3.551, R: 1560.8, rot: 85.2, tilt: 0,
    tex: 'europa', local: 7.9, phase0: 130,
    line: "Probably more water than all of Earth's oceans, under the ice.",
    life: 'There is strong evidence of an ocean under the ice.',
    stops: [
      s('The surface', '-160°C', 'Ice in every direction, and Jupiter filling the sky.'),
      s('Inside the ice', 'Slowly warming', 'Blue, then black.'),
      s('The ocean', 'About 0°C', 'Salt water that has never seen the Sun.'),
      s('The sea floor', 'Unknown', 'On Earth, places like this are full of life.'),
    ],
    facts: ['Europa goes round Jupiter in three and a half days.', 'A spacecraft called Europa Clipper is on its way there now.'],
    fall: 'europa',
  },
  {
    id: 'ganymede', name: 'Ganymede', kind: 'moon', parent: 'jupiter', a: 1070412, P: 7.155, R: 2634.1, rot: 171.7, tilt: 0,
    tex: 'ganymede', local: 10.0, phase0: 230,
    line: 'The biggest moon in the solar system. It is bigger than Mercury.',
    stops: [
      s('100 km up', 'Almost no air', 'Faint auroras flicker at the poles.'),
      s('The surface', '-160°C', 'Old dark ground, cut by bands of younger ice.'),
    ],
    facts: ['The only moon known to have its own magnetic field.', 'There is probably an ocean deep below.'],
    fall: 'ganymede',
  },
  {
    id: 'callisto', name: 'Callisto', kind: 'moon', parent: 'jupiter', a: 1882709, P: 16.689, R: 2410.3, rot: 400.5, tilt: 0,
    tex: 'callisto', local: 12.8, phase0: 300,
    line: 'One of the oldest surfaces in the solar system.',
    stops: [
      s('100 km up', 'Almost no air', 'Craters on top of craters.'),
      s('The surface', '-140°C', 'Very little has happened here for four billion years.'),
    ],
    facts: ['A day lasts 17 Earth days.'],
    fall: 'callisto',
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', a: 9.537, P: 10759.22, L0: 49.94, inc: 2.49, node: 113.7,
    R: 58232, rot: 10.656, tilt: 26.73, tex: 'saturn', atmo: [1.0, 0.88, 0.66], atmoStrength: 0.35, rings: true,
    line: 'Hydrogen and helium, with nothing to land on.',
    stops: [
      s('The cloud tops', '-139°C', 'Ammonia ice, gold in the sunlight. The wind reaches 1,800 km an hour.'),
      s('200 km down', '0°C', 'Water clouds, and lightning far stronger than ours.'),
      s('1,000 km down', 'Over 1,000°C', 'No light reaches here. The gas is slowly becoming liquid.'),
      s('Far below', 'Thousands of degrees', 'Hydrogen becomes metal. You became part of Saturn long ago.'),
    ],
    facts: ['A day lasts about ten and a half hours.', 'The rings are mostly water ice, and in most places only about 10 metres thick.'],
    fall: 'saturn',
  },
  {
    id: 'enceladus', name: 'Enceladus', kind: 'moon', parent: 'saturn', a: 237948, P: 1.370, R: 252.1, rot: 32.9, tilt: 0,
    tex: 'enceladus', local: 8.2, phase0: 70, minR: 0.26,
    line: 'A tiny white moon that sprays its ocean into space.',
    life: 'There is liquid water here, salt, warmth and the ingredients for life. Nobody has been back to look.',
    stops: [
      s('100 km up', 'Ice crystals', 'You are falling through a fountain of sea water.'),
      s('The surface', '-200°C', 'The brightest, whitest ground in the solar system.'),
      s('Inside the ice', 'Slowly warming', 'Follow the crack down.'),
      s('The ocean', 'About 0°C', 'Salt water, all the way round the moon.'),
      s('The sea floor', 'Perhaps 90°C', 'Hot water seems to rise from the rock here.'),
    ],
    facts: ['Only about 500 km across.', 'Enceladus goes round Saturn in 33 hours.'],
    fall: 'enceladus',
  },
  {
    id: 'titan', name: 'Titan', kind: 'moon', parent: 'saturn', a: 1221870, P: 15.945, R: 2574.7, rot: 382.7, tilt: 0,
    tex: 'titan', local: 13.5, phase0: 200, atmo: [1.0, 0.62, 0.25], atmoStrength: 1.4, tint: [1.0, 0.72, 0.42], haze: 0.72, hazeCol: [0.78, 0.5, 0.22],
    line: 'Rain, rivers and seas, all of them liquid methane.',
    life: 'There are methane seas on top, and perhaps pockets of warm water deep in the ice.',
    stops: [
      s('300 km up', '-90°C', 'Orange haze, thicker than any smog.'),
      s('20 km up', '-195°C', 'Methane rain, falling as slowly as snow.'),
      s('The shore', '-179°C', 'The air is so thick that you could strap on wings and fly.'),
    ],
    facts: ['A day lasts 16 Earth days.', 'A European probe landed here in 2005.'],
    fall: 'titan',
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', a: 19.19, P: 30688.5, L0: 313.23, inc: 0.77, node: 74.0,
    R: 25362, rot: -17.24, tilt: 97.77, tex: 'uranus', atmo: [0.6, 0.95, 1.0], atmoStrength: 0.6,
    line: 'The planet that fell on its side.',
    stops: [
      s('The cloud tops', '-197°C', 'Methane turns the light blue-green. The clouds smell of rotten eggs.'),
      s('Deeper', 'Rising fast', 'The blue goes dark. There is still no ground.'),
      s('Far below', 'Thousands of degrees', 'A hot, heavy ocean of water, ammonia and methane.'),
    ],
    facts: ['Each pole gets about 42 years of light, then 42 years of darkness.', 'A year lasts 84 Earth years.'],
    fall: 'uranus',
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', a: 30.07, P: 60182, L0: 304.88, inc: 1.77, node: 131.8,
    R: 24622, rot: 16.11, tilt: 28.32, tex: 'neptune', atmo: [0.35, 0.55, 1.0], atmoStrength: 0.7,
    line: 'The last planet, and the windiest.',
    stops: [
      s('The cloud tops', '-201°C', 'The wind reaches about 2,000 km an hour.'),
      s('Deeper', 'Rising fast', 'Sunlight was already 900 times fainter here. Now it is gone.'),
      s('Far below', 'Thousands of degrees', 'It may be raining diamonds.'),
    ],
    facts: ['One year lasts 165 Earth years.', 'A day lasts about 16 hours.'],
    fall: 'neptune',
  },
  {
    id: 'triton', name: 'Triton', kind: 'moon', parent: 'neptune', a: 354759, P: -5.877, R: 1353.4, rot: 141.0, tilt: 0,
    tex: 'triton', local: 5.6, phase0: 20, inc: 23, tint: [1.0, 0.86, 0.84],
    line: 'A moon that goes round its planet backwards.',
    stops: [
      s('8 km up', 'Nitrogen gas', 'The geysers reach this high.'),
      s('The surface', '-235°C', 'Pink nitrogen ice, with Neptune hanging in the sky.'),
    ],
    facts: ['Probably a captured world from the edge of the solar system.', 'Only one spacecraft has ever visited, in 1989.'],
    fall: 'triton',
  },
  {
    id: 'pluto', name: 'Pluto', kind: 'planet', a: 39.48, P: 90560, L0: 238.93, inc: 17.16, node: 110.3,
    R: 1188.3, rot: -153.29, tilt: 122.53, tex: 'pluto', atmo: [0.55, 0.7, 1.0], atmoStrength: 0.35,
    line: 'Small, far away, and it has a heart.',
    stops: [
      s('100 km up', 'Thin blue haze', 'Layer upon layer of it.'),
      s('The heart', '-230°C', 'A glacier of frozen nitrogen, slowly turning over.'),
    ],
    facts: ['A day lasts more than six Earth days.', 'A year lasts 248 Earth years.'],
    fall: 'pluto',
  },
];

// Stars: positions in light years in the ecliptic frame used by the scene (x, y = ecliptic north, z),
// derived from the HYG database. absmag is absolute visual magnitude, ci is B-V colour index.
export const STARS = [
  { id: 'proxima-centauri', name: 'Proxima Centauri', pos: [-1.5403, -2.976, 2.5752], absmag: 15.447, ci: 1.807, Rsun: 0.154, temp: 3040,
    line: 'The nearest star to the Sun, 4.2 light years away.' },
  { id: 'alpha-centauri', name: 'Alpha Centauri', pos: [-1.6151, -2.9239, 2.7397], absmag: 4.379, ci: 0.71, Rsun: 1.22, temp: 5790, binary: true,
    line: 'Two suns, circling each other every 80 years.' },
  { id: 'sirius', name: 'Sirius', pos: [-1.6123, -5.483, -6.4274], absmag: 1.454, ci: 0.009, Rsun: 1.71, temp: 9940,
    line: 'The brightest star in our night sky, 8.6 light years away.' },
  { id: 'vega', name: 'Vega', pos: [3.1329, 22.0576, 11.4392], absmag: 0.604, ci: -0.001, Rsun: 2.4, temp: 9600, oblate: 0.88,
    line: 'In about 12,000 years, this will be the North Star.' },
  { id: 'arcturus', name: 'Arcturus', pos: [-28.7782, 18.7655, 12.9537], absmag: -0.307, ci: 1.239, Rsun: 25.4, temp: 4290,
    line: 'An old orange giant, 37 light years away.' },
  { id: 'polaris', name: 'Polaris', pos: [4.3806, 395.4807, -175.1861], absmag: -3.643, ci: 0.636, Rsun: 37.5, temp: 6015,
    line: 'The North Star, for now.' },
  { id: 'betelgeuse', name: 'Betelgeuse', pos: [10.4021, -137.4789, -478.4813], absmag: -5.469, ci: 1.5, Rsun: 760, temp: 3600, cells: 1.6,
    line: 'It will explode one day. Perhaps it already has.' },
  { id: 'rigel', name: 'Rigel', pos: [168.3001, -445.983, -719.2216], absmag: -6.933, ci: -0.03, Rsun: 79, temp: 12100,
    line: 'Tens of thousands of times brighter than the Sun.' },
  { id: 'antares', name: 'Antares', pos: [-190.9402, -44.1202, 517.9084], absmag: -5.089, ci: 1.865, Rsun: 680, temp: 3660, cells: 1.8,
    line: 'Put it where the Sun is and it would swallow Mars.' },
];

// Exoplanets and their host stars, at their real positions (light years, scene ecliptic frame).
export const EXOPLANETS = [
  { id: 'trappist-1-e', name: 'TRAPPIST-1 e', host: 'TRAPPIST-1', pos: [39.4037, 0.4496, 10.0192], absmag: 18.3, ci: 2.0,
    starTemp: 2566, starAngular: 0.019, kind: 'exoplanet', look: 'eyeball',
    line: 'Rocky, almost the size of Earth, 40 light years away.',
    facts: ['One side probably always faces its star. Endless day, endless night, and a ring of sunset in between.', 'A year lasts six days.'],
    life: 'It could have oceans, if it has air. We are still trying to find out.' },
  { id: 'lhs-1140-b', name: 'LHS 1140 b', host: 'LHS 1140', pos: [46.2673, -15.4771, -3.318], absmag: 13.3, ci: 1.9,
    starTemp: 3096, starAngular: 0.0105, kind: 'exoplanet', look: 'ice',
    line: 'Bigger than Earth, and lighter than a rocky world its size should be.',
    facts: ['49 light years away.', 'A year lasts 25 days.'],
    life: 'It may be covered in water or ice. This has not been confirmed.' },
  { id: 'k2-18-b', name: 'K2-18 b', host: 'K2-18', pos: [-122.0758, 8.7067, -21.1502], absmag: 10.6, ci: 1.5,
    starTemp: 3457, starAngular: 0.0096, kind: 'exoplanet', look: 'hycean',
    line: 'Between Earth and Neptune in size. Nothing like it goes round our Sun.',
    facts: ['124 light years away.', 'A year lasts 33 days.'],
    life: 'Possibly rich in water. Nobody knows if there is an ocean.' },
];

// Black holes. Gaia BH21 lives in the stars layer (light years, ecliptic frame),
// Sagittarius A* at the galactic centre, M87* inside M87.
export const BLACK_HOLES = [
  { id: 'gaia-bh21', name: 'Gaia BH21', kind: 'blackhole', layer: 'stars', pos: [-84.6142, 211.9782, 608.6096], dormant: true,
    line: 'The nearest black hole we know of, 650 light years away. It was announced in December 2026.',
    facts: ['Ten times the mass of the Sun, only 60 km across.'] },
  { id: 'sagittarius-a', name: 'Sagittarius A*', kind: 'blackhole', layer: 'galaxy', pos: [0, 0, 0],
    line: 'The centre of our galaxy, 27,000 light years away.',
    facts: ['As heavy as four million Suns.'] },
  { id: 'm87', name: 'M87*', kind: 'blackhole', layer: 'galaxies', pos: [3.5024, 52.9974, 14.2832], jet: true,
    line: 'The first black hole ever photographed, 55 million light years away.',
    facts: ['As heavy as 6.5 billion Suns.'] },
];

export const ANDROMEDA = {
  id: 'andromeda-galaxy', name: 'Andromeda galaxy', kind: 'galaxy', layer: 'galaxies', pos: [-1.2035, -0.9192, -1.9892],
  line: 'This light left 2.5 million years ago. It is coming towards us.',
};

export const LIFE_ORDER = ['mars', 'europa', 'enceladus', 'titan', 'trappist-1-e', 'lhs-1140-b', 'k2-18-b'];

// Positions in other frames (computed from catalogue coordinates)
export const FRAMES = {
  // Galactic centre as seen from the Sun, light years, scene ecliptic frame
  gcFromSunEcl: [-1463.5315, -2572.951, 26505.224],
  // Sun in the galaxy layer (kly, galactic frame: x toward centre, y north galactic pole)
  sunInGalaxy: [-26.67, 0.066, 0],
  // rows: ecliptic-frame basis vectors expressed in the galactic frame
  eclToGal: [[-0.054876, -0.867666, -0.494109], [-0.096477, 0.497147, -0.862286], [0.993821, 0.000352, -0.110991]],
  // other galaxies, Mly, galactic frame centred on the Milky Way
  galaxies: {
    m33: [-1.6084, -1.4195, -1.6884],
    lmc: [0.0249, -0.0885, 0.1346],
    smc: [0.0787, -0.1418, 0.1221],
    m81: [-7.0371, 7.726, -5.4798],
    cenA: [7.4412, 4.1223, 9.0219],
    m104: [9.2972, 24.2202, 17.151],
    m51: [-2.1547, 21.4085, -8.126],
  },
};

export const LY = 9.4607e15;
export const AU = 1.495978707e11;
