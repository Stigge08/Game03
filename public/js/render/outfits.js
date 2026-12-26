// What a soldier wears and which model his class's gun is: one line for each class, in the order of CLASSES (shared/classes.js).
// The names are folders in assets/characters/ and assets/weapons/. All characters share one skeleton, so any of them can be
// worn by any soldier, and every class can get clothes of its own on both sides by changing its line.
//    side 1 (and nobody's)  side 2           the gun in slot 1
const TABLE = [
  ['rugged_operator', 'rebel_vest', 'rifle_generic'],      // Assault
  ['rugged_operator', 'rebel_jacket', 'smg_generic'],      // Medic
  ['rugged_operator', 'rebel_vest', 'lmg_generic'],        // Support
  ['rugged_operator', 'rebel_recon', 'marksman_generic'],  // Recon
  ['rugged_operator', 'rebel_jacket', 'smg_generic'],      // Engineer
];
const of = (kit) => TABLE[kit] || TABLE[0];
export const outfitOf = (team, kit) => of(kit)[team === 2 ? 1 : 0];
export const OUTFITS = [...new Set(TABLE.flatMap((t) => t.slice(0, 2)))], ARMS = TABLE.map((t) => t[2]);   // (each to be loaded once; ARMS by class)
