// Scenario: small town, bacterial pathogen from the waterworks.
export const SCENARIO = {
  id: 'quellbach',
  textKey: 'quellbach',
  seed: 0x5e2304,
  size: 'small',
  era: 'present',
  faction: 'army',
  pathogen: 'bacterial',
  patientZeroSite: 'waterworks',
  farmDurationS: 540,
  classicStart: false,
  startResources: { money: 12000, material: 1600, personnel: 50 },
  difficulty: 'normal',
  victory: { kinds: ['eradication', 'evacuation'], all: false },
  // Until rail and road evacuation exist (M8), sheltered civilians count as evacuated: 30 % fits safe zones.
  evacuationShare: 0.3,
  medals: { bronze: 1800, silver: 4200, gold: 7500 },
};
