/** Fictional public campus. Units are metres; entrance positions sit outside the facade. */
export type Kind = "hall" | "science" | "library" | "arts" | "sports";
export interface Building {
  id: Kind;
  name: string;
  position: [number, number];
  rotation: number;
  dimensions: [number, number, number];
  entrance: [number, number];
  radius: number;
  departments: string[];
  people: [string, string][];
  facilities: string[];
  interior?: string;
}
export const campus: Building[] = [
  {
    id: "hall",
    name: "Main hall",
    position: [-17, -13],
    rotation: 0,
    dimensions: [14, 6, 8],
    entrance: [-17, -7],
    radius: 3.3,
    departments: ["Administration", "Admissions"],
    people: [
      ["Mira Shah", "Campus director"],
      ["Dev Rao", "Admissions lead"],
    ],
    facilities: ["Reception", "Admissions office"],
  },
  {
    id: "science",
    name: "Science block",
    position: [2, -15],
    rotation: 0,
    dimensions: [13, 6.8, 8],
    entrance: [2, -9],
    radius: 3.3,
    departments: ["Science", "Mathematics"],
    people: [
      ["Aditi Sen", "Science teacher"],
      ["Kabir Das", "Mathematics teacher"],
    ],
    facilities: ["Laboratory wing", "Teaching rooms"],
  },
  {
    id: "library",
    name: "Library",
    position: [-17, 12],
    rotation: Math.PI,
    dimensions: [12, 4.2, 8],
    entrance: [-17, 6],
    radius: 3.3,
    departments: ["Library"],
    people: [["Meera Roy", "Librarian"]],
    facilities: ["Reading room", "Circulation desk"],
  },
  {
    id: "arts",
    name: "Arts studio",
    position: [15, 15],
    rotation: Math.PI,
    dimensions: [11, 5.2, 8],
    entrance: [15, 9],
    radius: 3.3,
    departments: ["Performing Arts", "Visual Arts"],
    people: [
      ["Riya Jain", "Arts coordinator"],
      ["Sam Gill", "Music teacher"],
    ],
    facilities: ["Rehearsal studio", "Art room"],
  },
  {
    id: "sports",
    name: "Sports ground",
    position: [23, -10],
    rotation: 0,
    dimensions: [16, 0, 16],
    entrance: [23, -1],
    radius: 3.3,
    departments: ["Physical Education"],
    people: [["Tara Bose", "Sports coach"]],
    facilities: ["Playing field", "Goalposts"],
  },
];
export function nearby(x: number, z: number) {
  let best: Building | null = null,
    distance = Infinity;
  for (const b of campus) {
    const d = Math.hypot(x - b.entrance[0], z - b.entrance[1]);
    if (d < b.radius && d < distance) {
      best = b;
      distance = d;
    }
  }
  return best;
}
export type Obstacle = {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
};
export const trees = [
  [-28, -20],
  [-25, -2],
  [-29, 11],
  [-24, 20],
  [-8, 18],
  [-6, -22],
  [11, -22],
  [27, 16],
  [29, 8],
  [8, 20],
  [32, -21],
  [-28, -8],
];
export const benches = [
  [-6, 2],
  [6, 2],
  [-8, 9],
  [8, -6],
];
export const obstacles: Obstacle[] = [
  ...campus
    .filter((b) => b.id !== "sports")
    .map((b) => ({
      x: b.position[0],
      z: b.position[1],
      w: b.dimensions[0],
      h: b.dimensions[1],
      d: b.dimensions[2],
    })),
  ...trees.map(([x, z]) => ({ x, z, w: 0.9, d: 0.9, h: 4 })),
  ...benches.map(([x, z]) => ({ x, z, w: 2.4, d: 0.8, h: 0.95 })),
  { x: 0, z: -24, w: 70, d: 1, h: 2 },
  { x: 0, z: 24, w: 70, d: 1, h: 2 },
  { x: -34, z: 0, w: 1, d: 49, h: 2 },
  { x: 34, z: 0, w: 1, d: 49, h: 2 },
];
