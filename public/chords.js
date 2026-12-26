// Verified Guitar Chord Library: Major (7), Minor (7), Dominant 7th (7),
// Major 7th (7), Minor 7th (7), Suspended, Power, Diminished, Augmented & Extended.
// Frets ordered [Low E, A, D, G, B, High e]: -1 = muted, 0 = open, >0 = fret number.
export const CHORDS = [
  // MAJOR (A–G)
  { name: "A", label: "A Major", cat: "Major", frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], tip: "Tuck fingers close behind fret 2 so high E rings cleanly." },
  { name: "B", label: "B Major", cat: "Major", frets: [-1, 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], start: 1, barre: 2, tip: "Barre strings 1–5 at fret 2 and mute low E." },
  { name: "C", label: "C Major", cat: "Major", frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], tip: "Arch fingers high so open G and high E ring clearly." },
  { name: "D", label: "D Major", cat: "Major", frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], tip: "Strum from open D down; avoid low E and A strings." },
  { name: "E", label: "E Major", cat: "Major", frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], tip: "Full 6-string resonance — keep index upright on fret 1 of G." },
  { name: "F", label: "F Major", cat: "Major", frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], start: 1, barre: 1, tip: "Roll index slightly onto its bony side across fret 1." },
  { name: "G", label: "G Major", cat: "Major", frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], tip: "Strum all 6 strings with thumb centered behind the neck." },

  // MINOR (Am–Gm)
  { name: "Am", label: "A Minor", cat: "Minor", frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], tip: "Warm minor shape identical to E Major shifted one string down." },
  { name: "Bm", label: "B Minor", cat: "Minor", frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], start: 1, barre: 2, tip: "Barre strings 1–5 at fret 2 and lightly mute low E." },
  { name: "Cm", label: "C Minor", cat: "Minor", frets: [-1, 3, 5, 5, 4, 3], fingers: [0, 1, 3, 4, 2, 1], start: 3, barre: 3, tip: "A-minor barre shape moved to fret 3." },
  { name: "Dm", label: "D Minor", cat: "Minor", frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], tip: "Keep ring finger arched cleanly over high E string." },
  { name: "Em", label: "E Minor", cat: "Minor", frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], tip: "Ideal starter chord for smooth rhythm and strumming." },
  { name: "Fm", label: "F Minor", cat: "Minor", frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], start: 1, barre: 1, tip: "E-minor barre shape on fret 1 — stack middle finger for extra pressure if needed." },
  { name: "Gm", label: "G Minor", cat: "Minor", frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], start: 3, barre: 3, tip: "E-minor barre shape shifted up to fret 3." },

  // DOMINANT 7TH (A7–G7)
  { name: "A7", label: "A7", cat: "7th", frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 1, 0, 2, 0], tip: "Open G adds the bluesy flat-7 tone." },
  { name: "B7", label: "B7", cat: "7th", frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4], tip: "Classic blues turnaround chord; let open B ring." },
  { name: "C7", label: "C7", cat: "7th", frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], tip: "Add pinky on fret 3 of G to regular C Major." },
  { name: "D7", label: "D7", cat: "7th", frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], tip: "Compact triangle shape — strum top 4 strings." },
  { name: "E7", label: "E7", cat: "7th", frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], tip: "Rich resonant blues E7 across all 6 strings." },
  { name: "F7", label: "F7", cat: "7th", frets: [1, 3, 1, 2, 1, 1], fingers: [1, 3, 1, 2, 1, 1], start: 1, barre: 1, tip: "E7 barre shape placed across fret 1." },
  { name: "G7", label: "G7", cat: "7th", frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], tip: "Bright F on high E pulls smoothly back to C Major." },

  // MAJOR 7TH (Amaj7–Gmaj7)
  { name: "Amaj7", label: "A Major 7", cat: "Maj7", frets: [-1, 0, 2, 1, 2, 0], fingers: [0, 0, 2, 1, 3, 0], tip: "Dreamy major-7 voicing with G# on the G string." },
  { name: "Bmaj7", label: "B Major 7", cat: "Maj7", frets: [-1, 2, 4, 3, 4, 2], fingers: [0, 1, 3, 2, 4, 1], start: 1, barre: 2, tip: "Lush jazz/pop barre shape anchored at fret 2." },
  { name: "Cmaj7", label: "C Major 7", cat: "Maj7", frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], tip: "Lift index off C Major for a bright open B." },
  { name: "Dmaj7", label: "D Major 7", cat: "Maj7", frets: [-1, -1, 0, 2, 2, 2], fingers: [0, 0, 0, 1, 1, 1], tip: "Half-barre top 3 strings lightly with index at fret 2." },
  { name: "Emaj7", label: "E Major 7", cat: "Maj7", frets: [0, 2, 1, 1, 0, 0], fingers: [0, 3, 1, 2, 0, 0], tip: "Warm, airy E voicing great for indie and neo-soul." },
  { name: "Fmaj7", label: "F Major 7", cat: "Maj7", frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], tip: "Beginner-friendly open-E F chord with silky warmth." },
  { name: "Gmaj7", label: "G Major 7", cat: "Maj7", frets: [3, 2, 0, 0, 0, 2], fingers: [3, 2, 0, 0, 0, 1], tip: "F# on high E gives Gmaj7 an open, modern shimmer." },

  // MINOR 7TH (Am7–Gm7)
  { name: "Am7", label: "A Minor 7", cat: "Min7", frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], tip: "Mellow pop/jazz starter chord across 5 strings." },
  { name: "Bm7", label: "B Minor 7", cat: "Min7", frets: [-1, 2, 4, 2, 3, 2], fingers: [0, 1, 3, 1, 2, 1], start: 1, barre: 2, tip: "Barre strings 1–5 at fret 2; keep D string sounding under the barre." },
  { name: "Cm7", label: "C Minor 7", cat: "Min7", frets: [-1, 3, 5, 3, 4, 3], fingers: [0, 1, 3, 1, 2, 1], start: 3, barre: 3, tip: "Bm7 barre voicing moved up one half-step to fret 3." },
  { name: "Dm7", label: "D Minor 7", cat: "Min7", frets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], tip: "Mini-barre B and high E at fret 1." },
  { name: "Em7", label: "E Minor 7", cat: "Min7", frets: [0, 2, 2, 0, 3, 0], fingers: [0, 1, 2, 0, 3, 0], tip: "Rich modern Em7 with D ringing on the B string." },
  { name: "Fm7", label: "F Minor 7", cat: "Min7", frets: [1, 3, 1, 1, 1, 1], fingers: [1, 3, 1, 1, 1, 1], start: 1, barre: 1, tip: "Full barre across fret 1 with ring on fret 3 of A." },
  { name: "Gm7", label: "G Minor 7", cat: "Min7", frets: [3, 5, 3, 3, 3, 3], fingers: [1, 3, 1, 1, 1, 1], start: 3, barre: 3, tip: "Full barre on fret 3 — ideal for funk and neo-soul." },

  // SUSPENDED
  { name: "Dsus2", label: "Dsus2", cat: "Sus", frets: [-1, -1, 0, 2, 3, 0], fingers: [0, 0, 0, 1, 3, 0], tip: "Open high E adds crisp acoustic sparkle." },
  { name: "Dsus4", label: "Dsus4", cat: "Sus", frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 3, 4], tip: "Classic tension resolving down to D Major." },
  { name: "Asus2", label: "Asus2", cat: "Sus", frets: [-1, 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0], tip: "Airy two-finger shape that shines on acoustic." },
  { name: "Asus4", label: "Asus4", cat: "Sus", frets: [-1, 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0], tip: "Slide ring finger from fret 2 to 3 from A Major." },
  { name: "Esus4", label: "Esus4", cat: "Sus", frets: [0, 2, 2, 2, 0, 0], fingers: [0, 1, 2, 3, 0, 0], tip: "Resolves directly to E Major by moving one finger." },

  // POWER CHORDS
  { name: "E5", label: "E5 Power", cat: "Power", frets: [0, 2, 2, -1, -1, -1], fingers: [0, 1, 2, 0, 0, 0], tip: "Heavy low-end rock riff foundation." },
  { name: "A5", label: "A5 Power", cat: "Power", frets: [-1, 0, 2, 2, -1, -1], fingers: [0, 0, 1, 2, 0, 0], tip: "Punchy palm-muted rock chord on strings 5–3." },
  { name: "G5", label: "G5 Power", cat: "Power", frets: [3, 5, 5, -1, -1, -1], fingers: [1, 3, 4, 0, 0, 0], start: 3, tip: "Movable root-6 power chord — mute the top 3 strings." },
  { name: "D5", label: "D5 Power", cat: "Power", frets: [-1, -1, 0, 2, 3, -1], fingers: [0, 0, 0, 1, 3, 0], tip: "Tight open D power chord; mute high E." },

  // BARRE HIGHLIGHTS
  { name: "F#m", label: "F# Minor Barre", cat: "Barre", frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], start: 2, barre: 2, tip: "Common pop/rock barre chord at fret 2." },
  { name: "Bb", label: "Bb Major Barre", cat: "Barre", frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], start: 1, barre: 1, tip: "Root-5 major barre anchored at fret 1." },

  // DIMINISHED & AUGMENTED
  { name: "Bdim", label: "B Diminished", cat: "Dim/Aug", frets: [-1, 2, 3, 4, 3, -1], fingers: [0, 1, 2, 4, 3, 0], start: 1, tip: "Tense leading-tone triad resolving tightly to C Major." },
  { name: "Ddim", label: "D Diminished", cat: "Dim/Aug", frets: [-1, -1, 0, 1, 0, 1], fingers: [0, 0, 0, 1, 0, 2], tip: "Great chromatic passing chord between chords." },
  { name: "Caug", label: "C Augmented", cat: "Dim/Aug", frets: [-1, 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0], tip: "Symmetrical raised-5th chord for dramatic transitions." },
  { name: "Eaug", label: "E Augmented", cat: "Dim/Aug", frets: [0, 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0], tip: "Lifting color chord leading strongly into A Minor." },

  // EXTENDED
  { name: "Cadd9", label: "Cadd9", cat: "Extended", frets: [-1, 3, 2, 0, 3, 3], fingers: [0, 2, 1, 0, 3, 4], tip: "Keep ring & pinky anchored from G Major for effortless switches." },
  { name: "Gadd9", label: "Gadd9", cat: "Extended", frets: [3, 0, 0, 2, 0, 3], fingers: [2, 0, 0, 1, 0, 3], tip: "Wide, cinematic acoustic texture." },
  { name: "E9", label: "E9", cat: "Extended", frets: [0, 2, 0, 1, 0, 2], fingers: [0, 2, 0, 1, 0, 3], tip: "Bright funk/blues 9th coloring." },
  { name: "A9", label: "A9", cat: "Extended", frets: [-1, 0, 2, 4, 2, 3], fingers: [0, 0, 1, 3, 1, 2], start: 1, tip: "Smooth soul & jazz rhythm voicing." }
];
