// How each material behaves when it is hit, burned, or soaked.
export interface MatProps {
  hp: number;       // damage a typical element takes before it breaks
  flam: number;     // how fast it heats up next to fire (0 = never burns)
  burn: number;     // seconds of fuel
  density: number;  // debris weight
  chips: 'wood' | 'straw' | 'dust' | 'stone' | 'cloth' | 'metal' | 'leaf';
}
export const MATS: Record<string, MatProps> = {
  timber:  { hp: 85,  flam: 0.46, burn: 24, density: 0.7, chips: 'wood' },
  planks:  { hp: 42,  flam: 0.75, burn: 17, density: 0.6, chips: 'wood' },
  boards:  { hp: 38,  flam: 0.75, burn: 16, density: 0.6, chips: 'wood' },
  thatch:  { hp: 38,  flam: 2.1,  burn: 11, density: 0.3, chips: 'straw' },
  plaster: { hp: 46,  flam: 0.16, burn: 20, density: 1.0, chips: 'dust' },
  stone:   { hp: 165, flam: 0,    burn: 0,  density: 2.2, chips: 'stone' },
  shingle: { hp: 50,  flam: 0.22, burn: 22, density: 1.1, chips: 'stone' },
  cloth:   { hp: 16,  flam: 2.6,  burn: 6,  density: 0.2, chips: 'cloth' },
  leaf:    { hp: 30,  flam: 1.3,  burn: 10, density: 0.3, chips: 'leaf' },
  iron:    { hp: 140, flam: 0,    burn: 0,  density: 3.0, chips: 'metal' },
  cobble:  { hp: 120, flam: 0,    burn: 0,  density: 2.0, chips: 'stone' },
  dirt:    { hp: 60,  flam: 0,    burn: 0,  density: 1.4, chips: 'dust' },
  grass:   { hp: 40,  flam: 0,    burn: 0,  density: 0.8, chips: 'leaf' },
};
export const matOf = (m: string) => MATS[m] ?? MATS.timber;
