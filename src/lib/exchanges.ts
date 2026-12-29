// Ingredients people swap in a recipe because they'd rather have something else, like cheddar for a hard cheese. Swaps for food needs are
// separate (SWAPS in lib/needs.ts), and those still decide: menuFor ignores an exchange that doesn't suit the household. Foods they add
// to a recipe, like beef mince in a lentil bolognese, work the same way.
import { baseId, ingredient, INGREDIENTS, isCustom, RECIPES, type Item, type Ingredient, type Items } from "./food";
import { foodNames, gramsEach, toRecipe, type OwnRecipe } from "./recipes";

/**
 * What someone changed, by recipe id. `swaps` are by the recipe's own ingredient (its `baseId`): what to use instead, or "" to leave it out.
 * `added` is how much of each extra food goes in, for one portion in the food's own unit.
 */
export type Exchanges = Record<string, { swaps?: Record<string, string>; added?: Record<string, number> }>;
/** How many foods someone can add to one recipe, and how much of one, for one portion. */
export const MAX_ADDED = 20, MAX_AMOUNT = 5000;

/** How much does the job of 1g of the ordinary food, for ones that are stronger or that swell up when cooked. */
const STRENGTH: Record<string, number> = {
  garlicgranules: 0.25, oniongranules: 0.1, herbs: 0.33, tomatopuree: 0.25, turmeric: 0.33, chilli: 0.25,
  lentils: 0.5, drychickpeas: 0.5, greendrylentils: 0.5, splitpeas: 0.5,
};
/** How much of `to` replaces `q` of `from`: the same weight, or as many when both are counted alike. Null when we don't know what one weighs. */
export function sameAmount(from: string, to: string, q: number, items: Items): number | null {
  const a = ingredient(from, items), b = ingredient(to, items);
  if (a.unit === b.unit && !["g", "ml", "items", ""].includes(a.unit)) return q;
  const ga = gramsEach(from, items), gb = gramsEach(to, items);
  if (!ga || !gb) return null;
  return (q * ga * (STRENGTH[to] ?? 1)) / (gb * (STRENGTH[baseId(from, items)] ?? 1));
}

/** Foods that can stand in for each other, to suggest first. Ones near each other in a row are the most alike. */
const ALIKE = `
hardcheese parmesan cheese redleicester lfcheese dfcheese
mozzarella halloumi paneer feta brie cheese
ricotta cottagecheese softcheese mascarpone dfsoftcheese
yogurt greekyogurt wholegreek skyr lfyogurt soyayogurt coconutyogurt cremefraiche
doublecream cremefraiche mascarpone coconutmilkfull
milk lfmilk oatdrink soyadrink almonddrink ricedrink
butter spreadable dfspread
oil oliveoil sesameoil
chicken chickenbreast turkeysteak cookedchicken chickendrumsticks tofu
wholechicken chickendrumsticks chickenwings
mince beefmince mince15 lambmince lentils greenlentils
beefsteak lambsteak porkchops pork turkeysteak
dicedbeef dicedlamb dicedpork chicken
porkjoint gammon lamblegjoint wholechicken
bacon gammon sausages smokedsalmon mushrooms
fish cod haddock trout salmon prawns
salmon trout mackerel smokedsalmon
tuna tinnedmackerel sardines sardinesoil cookedchicken
prawns fish chickenbreast tofu
tofu tempeh paneer halloumi chickpeas
chickpeas whitebeans kidney blackbeans blackeyebeans greenlentils beans
lentils greendrylentils splitpeas drychickpeas
greenlentils puylentils lentils chickpeas
kale freshspinach cabbage spinach pakchoi sprouts leek
spinach freshspinach kale cabbage
salad lettuce rocket freshspinach
broccoli freshbroccoli tenderstem cauliflower greenbeans
peppers freshpeppers courgette tomato
courgette aubergine mushrooms freshpeppers squash
peas tinnedpeas edamame sugarsnaps mangetout greenbeans frozengreenbeans corn
corn tinnedcorn peas
greenbeans frozengreenbeans asparagus mangetout sugarsnaps tenderstem
onion frozenonion shallots leek springonion oniongranules
garlic garlicpuree garlicgranules
celery fennel carrot leek
carrot parsnip swede squash sweetpotato celery
potato sweetpotato tinnedpotato swede squash
beetroot rawbeetroot carrot
cucumber radish celery courgette
tomatoes passata pastasauce tomato cherrytomatoes
cherrytomatoes tomato freshpeppers
berries frozenstrawberries frozenblueberries frozenraspberries frozenblackberries strawberries blueberries raspberries
strawberries raspberries blueberries berries grapes
apple pear plum peach banana
orange satsuma grapefruit kiwi
mango peach melon
lemon lime vinegar
rice bulgur couscous quinoa barley paella
pasta spaghetti gfpasta gnocchi noodles
noodles eggnoodles ricenoodles spaghetti
bread rye gfbread gfveganbread pitta bagelthins bagels wraps
wraps pitta corntortillas naan bread
oats gfoats muesli granola wheatbiscuits cornflakes
oatcakes ricecakes crackers
almonds walnuts cashews mixednuts peanuts pumpkinseeds
pumpkinseeds sesameseeds chia
pb almondbutter tahini
raisins apricots dates
honey maple sugar jam
stock chickenstock beefstock
soy tamari miso
herbs freshherbs
harissa sriracha gochujang chilli freshchilli
paprika chilli cumin
cumin coriander curry turmeric
currypaste thaipaste curry harissa
pesto dfpesto
flour selfraising cornflour
ginger turmericroot
capers olives
`.trim().split("\n").map((row) => row.split(" "));

const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}%]+/u).filter(Boolean);
/**
 * What could go in instead of an ingredient: the most alike when nothing's been typed, or else every food with those words in one of its
 * names, so "mature cheddar" finds Cheddar. `suits` says what the household can eat.
 */
export function options(from: string, typed: string, items: Items, suits: (id: string) => boolean): (Ingredient | Item)[] {
  const base = baseId(from, items);
  const can = (id: string) => id !== base && sameAmount(from, id, 1, items) !== null && suits(id);
  const want = words(typed);
  if (!want.length) {
    // rows that start with it are about it, so they come before the ones it's only part of
    const rows = ALIKE.filter((r) => r.includes(base)).sort((a, b) => Number(b[0] === base) - Number(a[0] === base));
    return [...new Set(rows.flat())].filter(can).map((id) => ingredient(id, items));
  }
  return search(typed, items, can);
}
/** Every food with the typed words in one of its names. `can` leaves out ones that won't do. */
export function search(typed: string, items: Items, can: (id: string) => boolean): (Ingredient | Item)[] {
  const want = words(typed);
  if (!want.length) return [];
  const all = [...Object.values(INGREDIENTS), ...Object.values(items).filter((i) => !i.of)];
  const found = all.filter((i) => can(i.id) && foodNames(i.id, items).some((name) => {
    const has = words(name);
    return want.every((w) => has.some((h) => h.startsWith(w)));
  }));
  const starts = (i: Ingredient) => Number(i.name.toLowerCase().startsWith(want[0]));
  return found.sort((a, b) => starts(b) - starts(a) || a.name.localeCompare(b.name));
}
/** How much of a food our recipes usually have for one portion, to start from when adding it. Null when none use it. */
export function usualAmount(id: string): number | null {
  const all = RECIPES.flatMap((x) => x.uses[id] ?? []).sort((a, b) => a - b);
  return all.length ? all[Math.floor(all.length / 2)] : null;
}
/** Every id in the rows above, for the tests. */
export const ALIKE_IDS = [...new Set(ALIKE.flat())];
/** Whether an id is a food people can choose: one of ours, or one the owner added that's still there. */
export const isChoice = (id: string, items: Items) => !isCustom(id) && (Object.hasOwn(INGREDIENTS, id) || (Object.hasOwn(items, id) && !items[id].of));
/**
 * Tells whether an id is something this person can price or tick off: a food people can choose, or something only added recipes have (a custom
 * ingredient or an exact product) that's in one of `own`, the ones they can see.
 */
export function inReach(own: OwnRecipe[], items: Items): (id: string) => boolean {
  const used = new Set(own.flatMap((x) => Object.keys(toRecipe(x, items).uses)));
  return (id) => isChoice(id, items) || used.has(id);
}
