// What kind of dish a recipe is, to browse by on /recipes. Which meal it's for is its slot, not this.
import { titleCase } from "./titleCase";

/** Each category and the built-in recipes in it, in the order they're shown. Every built-in recipe needs to be in one (tests/categories.test.ts). */
const DISHES: [category: string, ids: string][] = [
  ["Main Meals", `fish-wedges lemon-herb-salmon-new baked-cod-tomatoes-olives turkey-burgers-wedges-slaw chicken-souvlaki-greek-salad stuffed-peppers-quinoa-black
    griddled-chicken-tabbouleh trout-warm-lentils-beetroot lean-steak-sweet-potato halloumi-courgette-quinoa-skewers turkey-meatballs-tomato-sauce baked-salmon-fennel-orange black-bean-burgers-corn
    beef-burgers-chips beef-stroganoff chicken-goujons-fries sausage-mash-gravy pork-chops-apple-mash lamb-koftas-couscous lamb-chops-minted-peas`],
  ["Bakes, Pies and Roasts", `roots-traybake chicken-traybake cottage-pie harissa-chicken-traybake-sweet pork-apple-sage-traybake beef-bean-cottage-pie fish-pie-leek-potato
    turkey-sweetcorn-black-bean roast-chicken-breast-root potato-hash
    beef-lasagne roast-chicken-legs-gravy chicken-leek-pie toad-in-the-hole shepherds-pie lamb-moussaka`],
  ["Pasta", `lentil-bolognese broccoli-pasta tuna-pasta turkey-bolognese-wholewheat-pasta prawn-courgette-chilli-linguine spaghetti-sardines-fennel-lemon pea-asparagus-ricotta-pasta
    tuna-nicoise-style-pasta lemon-chicken-orzo-style roast-squash-sage-pasta
    beef-bolognese creamy-chicken-mushroom-pasta bacon-carbonara`],
  ["Curries", `dal chickpea-curry chicken-lentil-spinach-curry tofu-thai-green-curry red-lentil-squash-dhal cauliflower-pea-chickpea-curry
    beef-keema-naan chicken-tikka-masala lamb-spinach-curry`],
  ["Stews and Chillies", `bean-chilli peanut-stew chickpea-spinach-sweet-potato tuscan-bean-kale-stew aubergine-chickpea-tagine-couscous chicken-vegetable-stew-butter
    ratatouille-white-beans-mozzarella
    beef-chilli-con-carne beef-stew-dumplings sausage-bean-casserole lamb-apricot-tagine irish-lamb-stew`],
  ["Noodles and Stir-Fries", `tofu-stirfry beef-broccoli-stir-fry sticky-ginger-tofu-noodles peanut-chicken-crunchy-veg pork-ginger-stir-fry
    black-pepper-beef-noodles chicken-chow-mein singapore-prawn-noodles tofu-pad-thai spicy-turkey-peanut-noodles garlic-mushroom-egg-noodles pork-yaki-soba
    cashew-chicken-stir-fry sweet-sour-pork kung-pao-tofu`],
  ["Rice and Grains", `bean-rice-bowl egg-rice chicken-rice chicken-quinoa-rainbow-veg moroccan-chickpea-couscous halloumi-pepper-couscous-bowl edamame-avocado-brown-rice chicken-fajita-bowl
    smoked-haddock-leek-kedgeree gochujang-prawn-fried-rice tempeh-rainbow-rice-bowl mushroom-leek-barley-risotto miso-salmon-rice-pak
    honey-soy-chicken sticky-pork-fried-rice`],
  ["Soups", `lentil-soup minestrone carrot-rice-soup lentil-carrot-cumin-soup curried-parsnip-butter-bean pea-mint-feta-soup turkey-chilli-soup miso-mushroom-soba-style
    broccoli-cheddar-soup-toast
    chicken-noodle-soup pea-gammon-soup thai-red-chicken-noodle-soup`],
  ["Salads", `potato-salad peanut-noodles tuna-white-bean-red smoked-mackerel-beetroot-new greek-salad-chickpeas-pitta sesame-tofu-noodle-salad roast-squash-feta-puy egg-potato-green-bean
    prawn-mango-rice-noodle smoked-salmon-egg-rye cottage-cheese-apple-walnut pesto-chicken-bean-salad tomato-basil-mozzarella-bulgur mackerel-potato-green-bean lentil-tomato-side-salad white-bean-herb-side`],
  ["Jacket Potatoes", `tuna-jacket bean-jacket baked-sweet-potato-black
    coronation-chicken-jacket`],
  ["Toast, Sandwiches and Wraps", `beans-toast peanut-butter-banana-toast smoked-salmon-soft-cheese avocado-white-bean-toast baked-beans-egg-toast tofu-scramble-toast cottage-cheese-peach-rye
    chickpea-wrap sardine-toast hummus-falafel-spiced-chickpea turkey-avocado-open-sandwich chicken-hummus-pitta-crunchy sardines-tomatoes-toast black-bean-sweetcorn-quesadilla
    harissa-cauliflower-chickpea-pitta turkey-wraps smoky-fish-tacos-lime wholemeal-toast-hummus avocado-tomato-toast
    steak-onion-sandwich chicken-caesar-wrap blt-sandwich spiced-lamb-pittas`],
  ["Egg Dishes", "eggs-spinach poached-eggs-tomatoes-toast mushroom-spinach-omelette-toast frittata spinach-mushroom-frittata-potatoes egg-toast boiled-egg-cherry-tomatoes"],
  ["Porridge and Cereal", `banana-porridge overnight-oats apple-porridge apple-rice blueberry-almond-porridge apple-cinnamon-overnight-oats raspberry-chia-overnight-oats banana-cocoa-porridge
    strawberry-wholewheat-biscuits pear-walnut-ginger-porridge`],
  ["Yogurt and Smoothies", `berry-smoothie yogurt-oats mango-lime-skyr-bowl green-smoothie-seeded-toast spiced-plum-yogurt-oats yogurt-berries 
    warm-spiced-plums-yogurt yogurt-berries-seeds skyr-mango pear-yogurt-almonds banana-cocoa-soya-yogurt`],
  ["Desserts", `apple-crumble banana-muffins rice-pudding-jam chocolate-mug-cake raspberry-fool baked-apple-raisins lemon-sugar-pancakes bread-butter-pudding chocolate-yogurt-pots
    grilled-peaches-mascarpone strawberry-cheesecake-pots blueberry-sponge-pudding honey-flapjacks`],
  ["Fruit and Nuts", `cheese-apple fruit-salad apple-peanut-butter handful-of-almonds-satsuma dark-chocolate-strawberries banana-cinnamon dates-almond-butter pear-cheddar melon-mint
    kiwi-pumpkin-seeds frozen-grapes banana-peanut-butter apple-walnuts`],
  ["Nibbles and Dips", `banana-cookies chickpea-dip carrot-cucumber-sticks-hummus two-oatcakes-cottage-cheese home-popped-popcorn edamame-chilli-lime roasted-chickpeas
    rice-cakes-avocado oatcakes-soft-cheese edamame-sesame-side`],
];
export const CATEGORIES = DISHES.map(([c]) => c);
/** Where people's own recipes go until they choose. */
export const OTHER = "Other";
export const BUILT_IN = new Map(DISHES.flatMap(([c, ids]) => ids.split(/\s+/).map((id) => [id, c] as const)));

export const categoryOf = (x: { id: string; category?: string }) => x.category ?? BUILT_IN.get(x.id) ?? OTHER;

const key = (s: string) => s.toLowerCase().replace(/ies\b/g, "y").replace(/s\b/g, "");
/** A category as typed, or ours when it's the same but for capitals or a plural: "soup" is Soups. Anything else is a new one. */
export const categoryName = (typed: string) => [...CATEGORIES, OTHER].find((c) => key(c) === key(typed)) ?? titleCase(typed);

/** The ones in use, ours first, then people's own by name, then Other. */
export function sortCategories(used: Iterable<string>) {
  const place = (c: string) => (c === OTHER ? CATEGORIES.length + 1 : CATEGORIES.includes(c) ? CATEGORIES.indexOf(c) : CATEGORIES.length);
  return [...new Set(used)].sort((a, b) => place(a) - place(b) || a.localeCompare(b, "en"));
}
