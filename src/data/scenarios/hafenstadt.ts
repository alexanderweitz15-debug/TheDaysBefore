// Scenario: small city, classic start (no countdown, outbreak on button press), vague pathogen hints.
export const SCENARIO = {
  id: 'hafenstadt',
  textKey: 'hafenstadt',
  seed: 0x5e2302,
  size: 'small',
  era: 'present',
  faction: 'army',
  pathogen: 'parasitic',
  patientZeroSite: 'harbor',
  farmDurationS: 480,
  classicStart: true,
  startResources: { money: 5000, material: 300, personnel: 60 },
  difficulty: 'hard',
  victory: { kinds: ['eradication', 'hold'], all: false },
  holdUntilS: 900,
  medals: { bronze: 1500, silver: 3500, gold: 6000 },
};
