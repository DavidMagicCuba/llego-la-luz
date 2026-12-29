export const municipalities = ['Urbano Noris'];
export function normalize(s) {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export const circuits = { 'Urbano Noris': ['Urbano Noris 1', 'Urbano Noris 2'] };
