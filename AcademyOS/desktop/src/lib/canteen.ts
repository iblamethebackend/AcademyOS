export const canteenRole = 'Canteen';

export function cleanCanteenLabel(value: unknown,max: number) {
  if (typeof value!=='string') return null;
  const label=value.trim();
  return label && label.length<=max && !/[\u0000-\u001f\u007f]/.test(label) ? label : null;
}

export const isCanteenCampusId = (value: unknown): value is string =>
  typeof value==='string' && value===cleanCanteenLabel(value,64);

export const canteenMeals = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  snack: 'Snack',
  dinner: 'Dinner',
} as const;

export const canteenAllergens = {
  celery: 'Celery',
  gluten: 'Gluten-containing cereals',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  lupin: 'Lupin',
  milk: 'Milk',
  molluscs: 'Molluscs',
  mustard: 'Mustard',
  peanuts: 'Peanuts',
  sesame: 'Sesame',
  soy: 'Soy',
  sulphites: 'Sulphites',
  tree_nuts: 'Tree nuts',
} as const;

export type CanteenMeal = keyof typeof canteenMeals;
export type CanteenAllergen = keyof typeof canteenAllergens;
export type CanteenCampus = {id: string; name: string};

export function validCanteenAllergens(value:unknown):value is CanteenAllergen[]|null {
  if (value===null) return true;
  return Array.isArray(value) && value.length<=Object.keys(canteenAllergens).length
    && new Set(value).size===value.length
    && value.every(label=>typeof label==='string' && Object.hasOwn(canteenAllergens,label));
}

export type CanteenDish = {
  id: string;
  name: string;
  meal: CanteenMeal;
  allergens: CanteenAllergen[] | null;
  revision: number;
};

export type CanteenStockItem = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  minimum: number;
  revision: number;
};

export type CanteenSnapshot = {
  today: string;
  date: string;
  campuses: CanteenCampus[];
  campusId: string | null;
  dishes: CanteenDish[];
  stock: CanteenStockItem[];
  counts: {todayDishes: number; unreviewedToday: number; stockItems: number; lowStock: number};
  hasMoreStock: boolean;
};
