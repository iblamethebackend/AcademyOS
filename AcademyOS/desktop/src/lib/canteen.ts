export const canteenRole = 'Canteen';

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
