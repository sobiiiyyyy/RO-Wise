-- Reference data. Idempotent: re-running updates names/limits without duplicating.
--
-- IMPORTANT: min_allowed / max_allowed are *plausibility* bounds used to reject
-- data-entry mistakes (a pH of 140, a negative conductivity). They are not
-- regulatory compliance limits and are not used to judge water quality.

INSERT INTO water_quality_parameters
  (code, name, category, canonical_unit, min_allowed, max_allowed, decimals, display_order)
VALUES
  ('PH',    'pH',                          'physical',    'SU',          0,     14,     2, 10),
  ('TEMP',  'Temperature',                 'physical',    'degC',        0,     60,     1, 20),
  ('TURB',  'Turbidity',                   'physical',    'NTU',         0,     50,     2, 30),
  ('COND',  'Conductivity',                'physical',    'uS/cm',       0,     100000, 0, 40),
  ('TDS',   'Total Dissolved Solids',      'chemical',    'mg/L',        0,     70000,  0, 50),
  ('HARD',  'Total Hardness (as CaCO3)',   'chemical',    'mg/L',        0,     5000,   0, 60),
  ('ALK',   'Total Alkalinity (as CaCO3)', 'chemical',    'mg/L',        0,     2000,   0, 70),
  ('CA',    'Calcium (as CaCO3)',          'chemical',    'mg/L',        0,     2000,   0, 80),
  ('MG',    'Magnesium (as CaCO3)',        'chemical',    'mg/L',        0,     1000,   0, 90),
  ('NA',    'Sodium',                      'chemical',    'mg/L',        0,     30000,  0, 100),
  ('CL',    'Chloride',                    'chemical',    'mg/L',        0,     40000,  0, 110),
  ('SO4',   'Sulfate',                     'chemical',    'mg/L',        0,     5000,   0, 120),
  ('SILICA','Silica (as SiO2)',            'chemical',    'mg/L',        0,     200,    2, 130),
  ('CL2',   'Free Chlorine',               'chemical',    'mg/L',        0,     10,     2, 140),
  ('FE',    'Iron',                        'chemical',    'mg/L',        0,     50,     2, 150),
  ('ORP',   'Oxidation-Reduction Potential','operational','mV',        -500,    1200,   0, 160),
  ('SDI',   'Silt Density Index',          'operational', '%/min',       0,     10,     2, 170)
ON CONFLICT (code) DO UPDATE SET
  name           = EXCLUDED.name,
  category       = EXCLUDED.category,
  canonical_unit = EXCLUDED.canonical_unit,
  min_allowed    = EXCLUDED.min_allowed,
  max_allowed    = EXCLUDED.max_allowed,
  decimals       = EXCLUDED.decimals,
  display_order  = EXCLUDED.display_order;

-- Settings used by the API; values are validated in application code.
INSERT INTO app_settings (key, value, description) VALUES
  ('readings.max_future_minutes', '5'::jsonb,
   'Reject a reading timestamped further than this into the future (clock drift tolerance).'),
  ('readings.require_items', 'true'::jsonb,
   'A reading must contain at least one measured parameter.'),
  ('alerts.enabled', 'false'::jsonb,
   'FYP-II: configurable threshold alerts. Disabled until the alert engine exists.')
ON CONFLICT (key) DO UPDATE SET
  value       = EXCLUDED.value,
  description = EXCLUDED.description;
