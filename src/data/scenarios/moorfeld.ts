// Scenario: medium damp town, fungal pathogen with spores and fruiting bodies.
export const SCENARIO = {
  id: 'moorfeld',
  textKey: 'moorfeld',
  seed: 0x5e2305,
  size: 'medium',
  era: 'present',
  faction: 'army',
  pathogen: 'fungal',
  patientZeroSite: 'church',
  farmDurationS: 600,
  classicStart: false,
  startResources: { money: 5200, material: 450, personnel: 50 },
  difficulty: 'normal',
  victory: { kinds: ['eradication', 'containment'], all: false },
  medals: { bronze: 1800, silver: 4200, gold: 7500 },
};
