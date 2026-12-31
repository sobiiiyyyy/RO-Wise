/**
 * Demo dataset.
 *
 * Deterministic on purpose: the same seed produces the same numbers, so a screenshot
 * taken today matches one taken tomorrow and the demo is reproducible during the viva.
 * A small LCG is used instead of Math.random for exactly that reason.
 */
import { Algorithm, hash } from '@node-rs/argon2';

const DEFAULT_PASSWORD = 'RoWise@2026';

/** Linear congruential generator — deterministic, obviously not cryptographic. */
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 2 ** 32;
  };
}

const USERS = [
  { email: 'admin@ro-wise.local', name: 'Admin User', role: 'super_admin' },
  { email: 'manager@ro-wise.local', name: 'Manager User', role: 'user' },
  { email: 'engineer@ro-wise.local', name: 'Engineer User', role: 'user' },
  { email: 'operator@ro-wise.local', name: 'Operator User', role: 'user' },
  { email: 'viewer@ro-wise.local', name: 'Viewer User', role: 'user' },
];

const PLANTS = [
  {
    code: 'RW-KHI-01',
    name: 'Karachi Industrial RO-1',
    location: 'Korangi Industrial Area, Karachi',
    feed_source: 'groundwater',
    design_capacity_m3h: 50,
    design_recovery_pct: 65,
    design_pressure_bar: 15.5,
    design_temperature_c: 30,
    stages: 2,
    vessels_total: 6,
    membranes_per_vessel: 6,
    membrane_model: 'FILMTEC BW30-400',
    members: [
      ['manager@ro-wise.local', 'plant_manager'],
      ['engineer@ro-wise.local', 'engineer'],
      ['operator@ro-wise.local', 'operator'],
    ],
  },
  {
    code: 'RW-SIT-02',
    name: 'SITE Textile RO-2',
    location: 'SITE Area, Karachi',
    feed_source: 'surface',
    design_capacity_m3h: 25,
    design_recovery_pct: 72,
    design_pressure_bar: 12,
    design_temperature_c: 32,
    stages: 1,
    vessels_total: 4,
    membranes_per_vessel: 6,
    membrane_model: 'FILMTEC BW30-365',
    members: [
      ['manager@ro-wise.local', 'plant_manager'],
      ['viewer@ro-wise.local', 'viewer'],
    ],
  },
];

/**
 * Typical values per sample point. Variability is applied afterwards.
 * Order matches the seeded water_quality_parameters codes.
 */
const BASELINES = {
  raw_feed: {
    PH: 7.4, TEMP: 28.5, TURB: 3.2, COND: 1850, TDS: 1210, HARD: 320, ALK: 180,
    CA: 210, MG: 95, NA: 280, CL: 210, SO4: 140, SILICA: 18, CL2: 0.4, FE: 0.15,
    ORP: 320, SDI: 3.5,
  },
  permeate: {
    PH: 6.9, TEMP: 29.2, TURB: 0.2, COND: 42, TDS: 28, HARD: 4, ALK: 6,
    CA: 3, MG: 1, NA: 8, CL: 6, SO4: 2, SILICA: 0.3, CL2: 0.05, FE: 0.01,
    ORP: 280, SDI: 0.6,
  },
  concentrate: {
    PH: 7.6, TEMP: 29.8, TURB: 6.5, COND: 5200, TDS: 3400, HARD: 900, ALK: 480,
    CA: 590, MG: 270, NA: 800, CL: 600, SO4: 400, SILICA: 52, CL2: 0.9, FE: 0.4,
    ORP: 340, SDI: 7.2,
  },
};

const POINTS = ['raw_feed', 'permeate', 'concentrate'];
const READING_COUNT = 16; // one every three days → ~45 days of history

const round = (value, decimals) => Number(value.toFixed(decimals));

export async function seedDemo(client, { password = DEFAULT_PASSWORD } = {}) {
  // Accounts can be renamed in the staff panel. Inserting by e-mail again would bring
  // admin@ro-wise.local back with the published demo password, as a second super admin.
  const accounts = await client.query('SELECT count(*)::int AS count FROM users');
  if (accounts.rows[0].count > 0) return { skippedUsers: true };

  const random = createRandom(20_261_101);
  const passwordHash = await hash(password, { algorithm: Algorithm.Argon2id });

  // ── users ────────────────────────────────────────────────────────────────
  for (const user of USERS) {
    await client.query(
      `INSERT INTO users (email, password_hash, full_name, global_role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name`,
      [user.email, passwordHash, user.name, user.role]
    );
  }

  const userIds = new Map(
    (await client.query('SELECT id, email FROM users')).rows.map((row) => [row.email, row.id])
  );
  const adminId = userIds.get('admin@ro-wise.local');

  // ── plants + membership ──────────────────────────────────────────────────
  for (const plant of PLANTS) {
    await client.query(
      `INSERT INTO plants
         (code, name, location, feed_source, design_capacity_m3h, design_recovery_pct,
          design_pressure_bar, design_temperature_c, stages, vessels_total,
          membranes_per_vessel, membrane_model, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (code) DO NOTHING`,
      [
        plant.code, plant.name, plant.location, plant.feed_source,
        plant.design_capacity_m3h, plant.design_recovery_pct, plant.design_pressure_bar,
        plant.design_temperature_c, plant.stages, plant.vessels_total,
        plant.membranes_per_vessel, plant.membrane_model, adminId,
      ]
    );

    const plantId = (
      await client.query('SELECT id FROM plants WHERE code = $1', [plant.code])
    ).rows[0].id;

    for (const [email, role] of plant.members) {
      await client.query(
        `INSERT INTO plant_members (plant_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (plant_id, user_id) DO NOTHING`,
        [plantId, userIds.get(email), role]
      );
    }
  }

  // ── chemical inventory ───────────────────────────────────────────────────
  // Each plant stocks four chemicals with a delivery and ~30 days of consumption,
  // one of them deliberately under its reorder level so the dashboard has a warning.
  const ledger = await client.query('SELECT count(*)::int AS count FROM inventory_transactions');
  if (ledger.rows[0].count === 0) {
    const chemicalIds = new Map(
      (await client.query('SELECT id, code FROM chemicals')).rows.map((row) => [row.code, row.id])
    );
    const STOCK = [
      { code: 'AS-PBTC', unit: 'kg', reorder: 100, receipt: 500, daily: 9.5 },
      { code: 'SBS-38', unit: 'kg', reorder: 80, receipt: 300, daily: 6.2 },
      { code: 'HCL-33', unit: 'L', reorder: 200, receipt: 250, daily: 7.8 },
      { code: 'NAOCL-12', unit: 'L', reorder: 50, receipt: 200, daily: 3.1 },
    ];

    for (const plant of PLANTS) {
      const plantId = (await client.query('SELECT id FROM plants WHERE code = $1', [plant.code])).rows[0].id;
      const recordedBy = userIds.get(plant.members[0][0]);

      for (const item of STOCK) {
        const chemicalId = chemicalIds.get(item.code);
        if (!chemicalId) continue;
        await client.query(
          `INSERT INTO plant_chemicals (plant_id, chemical_id, unit, reorder_level)
           VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
          [plantId, chemicalId, item.unit, item.reorder]
        );

        const receivedAt = new Date();
        receivedAt.setDate(receivedAt.getDate() - 30);
        await client.query(
          `INSERT INTO inventory_transactions
             (plant_id, chemical_id, type, quantity, occurred_at, batch_number, supplier, unit_cost, recorded_by)
           VALUES ($1, $2, 'receipt', $3, $4, $5, 'Karachi Chemicals Co.', 2.5, $6)`,
          [plantId, chemicalId, item.receipt, receivedAt, `B-${item.code}-001`, recordedBy]
        );

        for (let day = 29; day >= 1; day -= 1) {
          const usedAt = new Date();
          usedAt.setDate(usedAt.getDate() - day);
          usedAt.setHours(18, 0, 0, 0);
          const used = round(item.daily * (0.85 + random() * 0.3), 2);
          await client.query(
            `INSERT INTO inventory_transactions
               (plant_id, chemical_id, type, quantity, occurred_at, notes, recorded_by)
             VALUES ($1, $2, 'consumption', $3, $4, 'Daily dosing log', $5)`,
            [plantId, chemicalId, -used, usedAt, recordedBy]
          );
        }
      }
    }
  }

  // ── readings ─────────────────────────────────────────────────────────────
  // Skipped entirely when the plant already has data, which keeps `db:seed`
  // idempotent without needing a delete-first step.
  const existing = await client.query(
    'SELECT count(*)::int AS count FROM water_quality_readings'
  );
  if (existing.rows[0].count > 0) {
    return { skippedReadings: true, password };
  }

  const parameters = (
    await client.query('SELECT id, code, decimals FROM water_quality_parameters')
  ).rows;
  const parameterByCode = new Map(parameters.map((row) => [row.code, row]));

  const today = new Date();
  today.setHours(8, 0, 0, 0);

  let readingCount = 0;
  let itemCount = 0;

  for (const plant of PLANTS) {
    const plantId = (
      await client.query('SELECT id FROM plants WHERE code = $1', [plant.code])
    ).rows[0].id;
    const recordedBy = userIds.get(plant.members[0][0]);

    for (let index = 0; index < READING_COUNT; index += 1) {
      const sampledAt = new Date(today);
      sampledAt.setDate(sampledAt.getDate() - index * 3);

      for (const point of POINTS) {
        // A believable mix of lifecycle states, based on position in the series.
        const isVoid = index === 4 && point === 'concentrate';
        const isDraft = index === 0 && point === 'raw_feed';
        const status = isVoid ? 'void' : isDraft ? 'draft' : 'final';

        const inserted = await client.query(
          `INSERT INTO water_quality_readings
             (plant_id, sample_point, sampled_at, recorded_by, status, void_reason, notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT DO NOTHING
           RETURNING id`,
          [
            plantId,
            point,
            sampledAt,
            recordedBy,
            status,
            isVoid ? 'Sample container contaminated during collection; repeat scheduled.' : null,
            index === 0 ? 'Routine morning round.' : null,
          ]
        );

        if (inserted.rows.length === 0) continue; // already present
        const readingId = inserted.rows[0].id;
        readingCount += 1;

        const baseline = BASELINES[point];
        for (const [code, baseValue] of Object.entries(baseline)) {
          const parameter = parameterByCode.get(code);
          if (!parameter) continue;

          // ±6% spread, and pH wanders by ±0.15 rather than proportionally.
          const jitter = code === 'PH' ? (random() - 0.5) * 0.3 : (random() - 0.5) * 0.12 * baseValue;
          const value = round(Math.max(0, baseValue + jitter), parameter.decimals);

          await client.query(
            `INSERT INTO water_quality_items (reading_id, parameter_id, value, unit)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (reading_id, parameter_id) DO NOTHING`,
            [readingId, parameter.id, value, parameterUnit(code)]
          );
          itemCount += 1;
        }
      }
    }
  }

  return { skippedReadings: false, readingCount, itemCount, password };
}

/** Canonical unit per code, kept next to the baselines for readability. */
function parameterUnit(code) {
  const units = {
    PH: 'SU', TEMP: 'degC', TURB: 'NTU', COND: 'uS/cm', TDS: 'mg/L', HARD: 'mg/L',
    ALK: 'mg/L', CA: 'mg/L', MG: 'mg/L', NA: 'mg/L', CL: 'mg/L', SO4: 'mg/L',
    SILICA: 'mg/L', CL2: 'mg/L', FE: 'mg/L', ORP: 'mV', SDI: '%/min',
  };
  return units[code] ?? 'mg/L';
}
