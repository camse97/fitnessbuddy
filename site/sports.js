// Garmins Sportarten auf Deutsch: Gruppe, dann je Zeile Name < übergeordnete Sportart: typeKeys.
// Eine übergeordnete Sportart fasst alle ihre Unterarten zusammen, etwa „Rad allgemein“.
const TEXT = `
# Rad
Rad allgemein: cycling, bike_commute, bike_tour
Mountainbike < Rad allgemein: mountain_biking
Downhill < Mountainbike: downhill_biking
Enduro < Mountainbike: enduro_mtb
E-Mountainbike < Mountainbike: e_bike_mountain, e_enduro_mtb
Gravel < Rad allgemein: gravel_cycling, unbound_gravel_cycling
Rennrad < Rad allgemein: road_biking, road_cycling
E-Bike < Rad allgemein: e_bike_fitness
Indoor-Rad < Rad allgemein: indoor_cycling, indoor_bike, virtual_ride
Cyclocross < Rad allgemein: cyclocross
Bahnrad < Rad allgemein: track_cycling
BMX < Rad allgemein: bmx
Liegerad < Rad allgemein: recumbent_cycling
Handbike < Rad allgemein: hand_cycling, indoor_hand_cycling
# Laufen
Joggen: running, street_running
Trailrunning < Joggen: trail_running
Laufband < Joggen: treadmill_running, treadmill, indoor_running, virtual_run, indoor_track
Bahnlauf < Joggen: track_running
Ultralauf < Joggen: ultra_run
Hindernislauf < Joggen: obstacle_run
# Fitness
Gym: fitness_equipment
Krafttraining < Gym: strength_training
HIIT < Gym: hiit
Cardio < Gym: indoor_cardio, cardio_training
Crosstrainer < Gym: elliptical
Stepper < Gym: stair_climbing
Rudergerät < Gym: indoor_rowing
Seilspringen < Gym: jump_rope
Hyrox: hyrox, fitness_racing
Yoga: yoga
Pilates: pilates
Mobility: mobility
Tanzen: dance
Boxen: boxing
Kampfsport: mixed_martial_arts
Atemübungen: breathwork
Meditation: meditation
# Gehen und Berge
Wandern: hiking
Gehen: walking, casual_walking, speed_walking, indoor_walking, indoor_walk
Rucking: rucking
Bergsteigen: mountaineering
Klettern: rock_climbing
Kletterhalle < Klettern: indoor_climbing, floor_climbing
Bouldern < Klettern: bouldering
# Wasser
Schwimmen: swimming
Bahnschwimmen < Schwimmen: lap_swimming
Freiwasser < Schwimmen: open_water_swimming
Rudern: rowing
Stand-up-Paddling: stand_up_paddleboarding
Kajak: kayaking, paddle_sports
Kanu: paddling
Wildwasser: whitewater_rafting, whitewater_rafting_kayaking
Surfen: surfing
Windsurfen: windsurfing
Kitesurfen: kiteboarding, wind_kite_surfing
Wakeboard: wakeboarding
Wakesurfen: wakesurfing
Wasserski: waterskiing
Tubing: water_tubing
Segeln: sailing, offshore_grinding, onshore_grinding
Bootfahren: boating
Schnorcheln: snorkeling
Tauchen: diving, single_gas_diving, multi_gas_diving, gauge_diving, ccr_diving
Apnoetauchen < Tauchen: apnea_diving, apnea_hunting, pool_apnea
Wassersport: water_sports
# Winter
Ski alpin: resort_skiing, snow_skiing, resort_skiing_snowboarding
Snowboard: snowboarding, resort_snowboarding
Skitour: backcountry_skiing, backcountry_skiing_snowboarding
Splitboard: backcountry_snowboarding
Langlauf: cross_country_skiing
Langlauf Skating < Langlauf: skate_skiing
Schneeschuhwandern: snow_shoe
Eislaufen: skating
Schneemobil: snowmobiling
Wintersport: winter_sports, winter_sport
# Schlägersport
Padel: padel, paddelball
Tennis: tennis
Tischtennis: table_tennis
Badminton: badminton
Squash: squash
Racquetball: racquetball
Pickleball: pickleball
Platform Tennis: platform_tennis
Schlägersport: racket_sports, racquet_sports
# Team
Fussball: soccer
Basketball: basketball
Volleyball: volleyball
Eishockey: ice_hockey
Landhockey: field_hockey
American Football: american_football
Rugby: rugby
Baseball: baseball
Softball: softball
Cricket: cricket
Lacrosse: lacrosse
Ultimate Frisbee: ultimate_disc
Teamsport: team_sports
# Motor und Luft
Motorrad: motorcycling
Motocross: motocross
Quad: atv
Offroad: overland
Autorennen: auto_racing
Fliegen: flying
Fallschirm: sky_diving, wingsuit_flying
Hängegleiten: hang_gliding
Drohne: rc_drone
# Weitere
Triathlon: triathlon, multi_sport_triathlon
Multisport: multi_sport
Golf: golf
Disc Golf: disc_golf
Reiten: horseback_riding
Inlineskaten: inline_skating
Bogenschiessen: archery
Schiessen: shooting
Jagen: hunting, hunting_fishing
Angeln: fishing
Rollstuhl: wheelchair_push_run, wheelchair_push_walk, wheelchair_pushes, pushes, para_sports
Gaming: e_sport`;

export const OTHER = 'Anderes', BIKE = 'Rad allgemein';
export const GROUPS = []; // [{ name, sports }] in der Reihenfolge der Auswahl
const PARENT = {}, BY_TYPE = {};
for (const line of TEXT.trim().split('\n')) {
  if (line.startsWith('# ')) { GROUPS.push({ name: line.slice(2), sports: [] }); continue; }
  const [head, types] = line.split(': '), [name, parent] = head.split(' < ');
  GROUPS.at(-1).sports.push(name); PARENT[name] = parent;
  for (const t of types.split(', ')) BY_TYPE[t] = name;
}

// Genaue Sportart einer Einheit. Padel und Hyrox werden auch am Namen erkannt, weil ältere Uhren sie nicht kennen.
export function kind(a) {
  const type = (a.type || '').replace(/_(v2|ws)$/, ''), name = a.name || '';
  if (/hyrox/i.test(name)) return 'Hyrox';
  if (/\bpadel\b/i.test(name)) return 'Padel';
  if (BY_TYPE[type]) return BY_TYPE[type];
  if (/cycling|biking|bike/.test(type)) return BIKE;
  return /running|_run$/.test(type) ? 'Joggen' : OTHER;
}
// Die Sportart und alles, wozu sie zählt: Enduro, Mountainbike, Rad allgemein.
export function chain(name) { const out = []; for (; name; name = PARENT[name]) out.push(name); return out; }
export const matches = (a, name) => chain(kind(a)).includes(name);
export const top = a => chain(kind(a)).at(-1);
// Die genaueste der bevorzugten Sportarten, sonst „Anderes“.
export const bucket = (a, names) => chain(kind(a)).find(n => names.includes(n)) ?? OTHER;

// Frei benannte Sportart, etwa aus dem Trainingsplan, auf den Namen der Liste bringen.
const KNOWN = new Set(GROUPS.flatMap(g => g.sports));
export function named(text) {
  if (/^gym$|kraft/i.test(text)) return 'Krafttraining';
  if (KNOWN.has(text) || text === OTHER) return text;
  const hit = [[/enduro/i, 'Enduro'], [/mountain|mtb/i, 'Mountainbike'], [/gravel/i, 'Gravel'], [/rennrad/i, 'Rennrad'], [/rad|velo|bike/i, BIKE], [/jogg|lauf/i, 'Joggen']].find(([test]) => test.test(text));
  return hit ? hit[1] : text;
}

// Findet eine geplante Einheit draussen statt? Titel und Beschreibung verraten Training auf der Rolle.
const INSIDE = new Set(['Indoor-Rad', 'Laufband', 'Kletterhalle', 'Bouldern']), OUTSIDE = new Set(GROUPS.filter(g => ['Rad', 'Laufen', 'Gehen und Berge', 'Winter'].includes(g.name)).flatMap(g => g.sports).filter(s => !INSIDE.has(s)));
export const outdoor = s => OUTSIDE.has(named(s.sport)) && !/\b(rolle|rollentrainer|indoor|laufband|zwift|ergometer)\b/i.test(`${s.sport} ${s.title} ${s.details}`);
