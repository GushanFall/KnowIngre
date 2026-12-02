export type Scope = "personal" | "family";
export type Tab = "menu" | "recipes" | "inventory" | "history";
export interface User {
  id: string;
  username: string;
  isAdmin: boolean;
}
export interface Ingredient {
  name: string;
  amount: string;
  unit?: string;
  quantity?: number;
  optional?: boolean;
}
export type RecipePhoto = {
  id: string;
  url: string;
  uploadedAt: string | null;
};
export interface Recipe {
  id: string;
  name: string;
  tags: string[];
  ingredients: Ingredient[];
  steps: string[];
  notes: string;
  source: string;
  rating: number;
  cookedDates: string[];
  addedBy: string;
  updatedBy: string;
  created_at?: string;
  imageId?: string;
  imageUrl?: string;
  images?: RecipePhoto[];
}
export type RecipeDraft = Omit<
  Recipe,
  "id" | "cookedDates" | "created_at" | "addedBy" | "updatedBy"
>;
export interface Inventory {
  id: string;
  name: string;
  amount: string;
  unit: string;
  category: string;
  version: number;
  updated_at?: string;
}
export interface HistoryEntry {
  id: string;
  recipeId: string | null;
  recipeName: string;
  cookedAt: string;
  notes: string;
  username: string | null;
  userId: string | null;
  recipeTags: string[];
}
export interface Conversion {
  id: string;
  ingredient_name: string;
  ingredient_key: string;
  from_unit: string;
  to_unit: string;
  factor: number;
}
export interface Settings {
  baseUrl: string;
  hasApiKey: boolean;
  model: string;
}
export interface KitchenData {
  recipes: Recipe[];
  inventory: Inventory[];
  todayMenu: string[];
  unitConversions: Conversion[];
  history: HistoryEntry[];
  settings: Settings;
}
export interface FamilyInfo {
  family: { id: string; name: string; inviteCode: string } | null;
  members: Pick<User, "id" | "username">[];
}
export interface CookItem {
  name: string;
  recipeAmount: string;
  status: string;
  inventoryId: string | null;
  inventoryAmount?: string;
  inventoryUnit?: string;
  inventoryVersion?: number;
  deductionKey?: string;
  remaining?: string;
  skipDeduction?: boolean;
  insufficient?: boolean;
  convertedNeeded?: number | null;
  stockQuantity?: number | null;
  neededUnit?: string;
  conversionSource?: string;
  conversionIngredientName?: string;
  conversionPrompt?: { fromUnit: string; toUnit: string };
  requirements?: { name: string }[];
}
export interface CookPlan {
  snapshot: string;
  items: CookItem[];
  requiresConfirmation: boolean;
}
export interface Deduction {
  name: string;
  inventoryId: string;
  inventoryVersion?: number;
  deductionKey?: string;
  remove: boolean;
  remaining: string;
  unit: string;
}
export type CookSelection =
  | { kind: "single"; recipeId: string }
  | { kind: "menu"; initialPlan?: CookPlan };
export type ActiveDialog =
  | { kind: "recipe"; id?: string }
  | { kind: "inventory"; id?: string; name?: string }
  | { kind: "cook"; selection: CookSelection }
  | { kind: "settings" }
  | { kind: "assistant" }
  | { kind: "history-records" }
  | { kind: "history-entry"; entry?: HistoryEntry };
export interface ChatTurn {
  id: string;
  question: string;
  useInventory: boolean;
  answer: string;
  status: "streaming" | "completed" | "error" | "aborted";
  error?: string;
}
