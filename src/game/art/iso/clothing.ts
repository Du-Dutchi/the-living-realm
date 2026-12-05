/** Island-made wool and linen, drawn over the same rig for every citizen. */
export const CITIZEN_OUTFITS = ['tunic', 'apron', 'gown', 'militia'] as const;
export type CitizenOutfit = typeof CITIZEN_OUTFITS[number];

const TRADE_CLOTH = ['#926d4c', '#668554', '#965f49', '#677581', '#b2864b', '#4e7090', '#9b4953', '#826285'] as const;
const WORK_APRONS = new Set(['farmer', 'forager', 'builder', 'craftsman']);

/** Dress is seeded by the citizen's identity and trade. Mobilised citizens wear a wool field coat. */
export function citizenOutfit(citizen: { readonly id: number; readonly sex: string; readonly occupation: string }, mobilised: boolean): CitizenOutfit {
  if (mobilised) return 'militia';
  if (citizen.sex === 'female' && citizen.id % 3 !== 0) return 'gown';
  if (WORK_APRONS.has(citizen.occupation) || citizen.id % 5 === 0) return 'apron';
  return 'tunic';
}

export function outfitColour(outfit: CitizenOutfit, tunic: number): string {
  return outfit === 'militia' ? '#4b648d' : TRADE_CLOTH[tunic] ?? TRADE_CLOTH[0];
}

export function outfitSheet(outfit: CitizenOutfit): string {
  return outfit === 'tunic' ? 'cloth' : `cloth-${outfit}`;
}
