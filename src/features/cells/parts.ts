export interface PartInfo {
  key: string;
  name: string;
  description: string;
}

const PART_DICTIONARY: ReadonlyArray<{ match: RegExp; info: PartInfo }> = [
  {
    match: /^footplate$/,
    info: {
      key: 'footplate',
      name: 'Pelat Dasar (Footplate)',
      description: 'Dudukan mekanis menara AERIS pada permukaan lantai.',
    },
  },
  {
    match: /^base$/,
    info: {
      key: 'base',
      name: 'Modul Dasar (Base)',
      description: 'Rumah elektronik utama, buffer CO₂, dan pompa vakum.',
    },
  },
  {
    match: /vacuum_pump/,
    info: {
      key: 'vacuum_pump',
      name: 'Pompa Vakum',
      description: 'Menarik gas CO₂ terdesorpsi menuju buffer selama fase harvest.',
    },
  },
  {
    match: /^crown$/,
    info: {
      key: 'crown',
      name: 'Mahkota (Crown)',
      description: 'Unit atas tempat blower pengisap udara lingkungan terpasang.',
    },
  },
  {
    match: /crown_fan/,
    info: {
      key: 'crown_fan',
      name: 'Blower Utama (Crown Fan)',
      description: 'Mengalirkan udara melalui kolom sorben saat fase capture.',
    },
  },
  {
    match: /_sorbent$|_monolith$|_carbon$/,
    info: {
      key: 'sorbent',
      name: 'Media Sorben / Monolith',
      description: 'Material aktif penangkap CO₂ yang dipanaskan saat regenerasi.',
    },
  },
  {
    match: /_shell$/,
    info: {
      key: 'shell',
      name: 'Cangkang Cell (Shell)',
      description: 'Selubung luar silinder anodisasi pelindung modul cell.',
    },
  },
  {
    match: /_sleeve$/,
    info: {
      key: 'sleeve',
      name: 'Selongsong (Sleeve)',
      description: 'Lapisan penyekat termal di antara shell dan ruang sorben.',
    },
  },
  {
    match: /_core$/,
    info: {
      key: 'core',
      name: 'Inti Pemanas (Core)',
      description: 'Struktur inti internal penyalur panas ke media sorben.',
    },
  },
  {
    match: /_electrode/,
    info: {
      key: 'electrodes',
      name: 'Elektroda',
      description: 'Konduktor daya pemanas untuk siklus regenerasi termal.',
    },
  },
  {
    match: /_iris_/,
    info: {
      key: 'iris',
      name: 'Katup Iris',
      description: 'Diafragma atas/bawah pengatur bukaan aliran udara cell.',
    },
  },
  {
    match: /_pt1000$/,
    info: {
      key: 'pt1000',
      name: 'Sensor Suhu PT1000',
      description: 'Probe RTD pembaca temperatur internal media sorben.',
    },
  },
  {
    match: /_solenoid$/,
    info: {
      key: 'solenoid',
      name: 'Katup Solenoid',
      description: 'Katup jalur vakum untuk isolasi dan ekstraksi gas.',
    },
  },
  {
    match: /_spigot/,
    info: {
      key: 'spigot',
      name: 'Konektor Spigot & Pogo Pin',
      description: 'Antarmuka sambungan mekanis, seal O-ring, dan kontak listrik antar-cell.',
    },
  },
  {
    match: /_co2_led$/,
    info: {
      key: 'co2_led',
      name: 'Indikator LED CO₂',
      description: 'Menyala saat pembacaan sensor CO₂ berstatus valid dan fresh.',
    },
  },
  {
    match: /_led$/,
    info: {
      key: 'led',
      name: 'Indikator Fase Cell',
      description: 'Menunjukkan fase operasi aktif pada modul cell.',
    },
  },
  {
    match: /_duct$/,
    info: {
      key: 'duct',
      name: 'Saluran Udara (Duct)',
      description: 'Jalur aliran udara vertikal melalui susunan cell.',
    },
  },
];

export function resolvePartInfo(nodeName: string): PartInfo | null {
  const clean = nodeName.trim();
  if (!clean) return null;

  for (const entry of PART_DICTIONARY) {
    if (entry.match.test(clean)) {
      return entry.info;
    }
  }

  const cellMatch = /^cell_([1-6])$/.exec(clean);
  if (cellMatch) {
    const num = cellMatch[1] ?? '';
    const isT2 = num === '1' || num === '2';
    return {
      key: clean,
      name: isT2 ? `Cell_0${num}` : `Cell_0${num} (Konsep T6)`,
      description: isT2
        ? 'Modul penangkap CO₂ aktif yang terhubung ke sensor telemetri.'
        : 'Konsep T6 — tidak terpasang pada prototipe AERIS T2.',
    };
  }

  return null;
}

export interface NamedNode {
  name: string;
  parent: NamedNode | null;
}

export function extractCellNumber(object: NamedNode): number | null {
  let cur: NamedNode | null = object;
  while (cur) {
    const m = /^cell_([1-6])(?:$|_)/.exec(cur.name);
    if (m && m[1]) {
      return Number(m[1]);
    }
    cur = cur.parent;
  }
  return null;
}
