// Scenario: medium town with chemical depot, chemical pathogen spread by gas.
export const SCENARIO = {
  id: 'rotenfels',
  textKey: 'rotenfels',
  seed: 0x5e2307,
  size: 'medium',
  era: 'present',
  faction: 'army',
  pathogen: 'chemical',
  patientZeroSite: 'airport',
  farmDurationS: 540,
  classicStart: false,
  startResources: { money: 5200, material: 450, personnel: 70 },
  difficulty: 'hard',
  victory: { kinds: ['eradication', 'hold'], all: false },
  holdUntilS: 900,
  medals: { bronze: 1800, silver: 4200, gold: 7500 },
};
