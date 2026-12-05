import { describe, expect, it } from 'vitest';
import { CITIZEN_OUTFITS, citizenOutfit, outfitColour, outfitSheet } from './clothing';

describe('citizen clothing', () => {
  it('chooses a persistent civilian cut from the citizen’s trade and appearance', () => {
    const settler = { id: 7, sex: 'male', occupation: 'settler' };
    expect(citizenOutfit(settler, false)).toBe('tunic');
    expect(citizenOutfit({ ...settler, occupation: 'builder' }, false)).toBe('apron');
    expect(citizenOutfit({ ...settler, sex: 'female' }, false)).toBe('gown');
    expect(new Set(CITIZEN_OUTFITS.map(outfitSheet)).size).toBe(CITIZEN_OUTFITS.length);
  });

  it('gives every mobilised trade the same colours and restores civilian clothing afterwards', () => {
    const farmer = { id: 3, sex: 'female', occupation: 'farmer' };
    expect(citizenOutfit(farmer, true)).toBe('militia');
    expect(citizenOutfit(farmer, false)).toBe('apron');
    expect(outfitColour('militia', 1)).toBe(outfitColour('militia', 6));
    expect(outfitColour('apron', 1)).not.toBe(outfitColour('apron', 6));
  });
});
