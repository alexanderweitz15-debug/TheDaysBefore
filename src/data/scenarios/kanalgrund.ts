// Scenario: small town with a dense sewer, parasitic pathogen.
export const SCENARIO = {
  id: 'kanalgrund',
  textKey: 'kanalgrund',
  seed: 0x5e2306,
  size: 'small',
  era: 'present',
  faction: 'army',
  pathogen: 'parasitic',
  patientZeroSite: 'station',
  farmDurationS: 480,
  classicStart: false,
  startResources: { money: 5200, material: 450, personnel: 60 },
  difficulty: 'normal',
  victory: { kinds: ['containment'], all: false },
  medals: { bronze: 1800, silver: 4200, gold: 7500 },
};
