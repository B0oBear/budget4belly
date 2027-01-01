// Ingredients, recipes and the sums on them. Shared by server functions and pages, so no server imports here.
// Prices are rough UK supermarket own-brand estimates in pence. The cheapest supermarket product (server/basePrices.ts) replaces them, and
// users override both on the shopping list.

import type { BasePrice } from "./basePrice";
import { MORE_RECIPES } from "./moreRecipes";
import { PLAN_RECIPES, r } from "./planRecipes";
import type { Unit } from "./recipes";

export type Slot = "breakfast" | "lunch" | "dinner" | "snack";
export const SLOTS: Slot[] = ["breakfast", "lunch", "dinner", "snack"];
/** The slots a plan fills by itself. */
export const PLANNED_SLOTS = SLOTS;
/** The day's meals, without the snack. */
export const MAIN_SLOTS = ["breakfast", "lunch", "dinner"] as const satisfies Slot[];
export type Currency = "GBP" | "EUR" | "USD" | "CAD" | "AUD";

/** `rate` turns the UK price estimates into a rough local one. It is not an exchange rate. */
export const CURRENCIES: Record<Currency, { label: string; locale: string; rate: number }> = {
  GBP: { label: "£ Pound", locale: "en-GB", rate: 1 },
  EUR: { label: "€ Euro", locale: "en-IE", rate: 1.2 },
  USD: { label: "$ US dollar", locale: "en-US", rate: 1.6 },
  CAD: { label: "$ Canadian dollar", locale: "en-CA", rate: 2 },
  AUD: { label: "$ Australian dollar", locale: "en-AU", rate: 2.1 },
};

export type Ingredient = {
  id: string;
  name: string;
  pack: number;
  /** "g" and "ml" have nutrition per 100; anything else is counted, with nutrition per item. */
  unit: string;
  price: number;
  aisle: string;
  kcal: number;
  protein: number;
  /** v: fruit or veg. p: beans and pulses, which count as one portion a day at most. */
  veg: "v" | "p" | "";
  /** In grams, like protein. Carbs don't include fibre. Not set when we don't know: items the owner added and people's own ingredients. */
  carbs?: number;
  fat?: number;
};

export type Level = "no" | "maybe" | "yes";
export type ItemDiet = "vegan" | "vegetarian" | "fish" | "meat";
/** Something the owner added to the shared list (lib/items.ts), with what we know about who can eat it. */
export type Item = Ingredient & {
  unit: "g" | "ml" | "items";
  veg: "v" | "";
  /** Grams in one, when the pack is a number of items. */
  each: number | null;
  diet: ItemDiet;
  /** Every allergen in lib/needs.ts, and the other intolerances the owner was sure about. */
  levels: Record<string, Level>;
  hasNutrition: boolean;
  /** Set on one exact supermarket product someone picked for a recipe ("shop-<id>"): the generic item it counts as. `pack` is that product's size. */
  of?: string;
};
/** By id. Pages and server functions load these from the database and pass them down. */
export type Items = Record<string, Item>;

// id|name|pack|unit|price|aisle|kcal|protein|veg|carbs|fat. What each one contains is in lib/needs.ts: add new rows there too.
const ROWS = `
onion|Onions|1000|g|100|Fruit and veg|40|1.1|v|8|0.1
garlic|Garlic|10|cloves|25|Fruit and veg|4|0.2||0.7|0
carrot|Carrots|1000|g|70|Fruit and veg|41|0.9|v|7.9|0.3
potato|Potatoes|2000|g|160|Fruit and veg|77|2||17|0.1
sweetpotato|Sweet potatoes|1000|g|120|Fruit and veg|86|1.6|v|18|0.2
cabbage|Cabbage|800|g|80|Fruit and veg|25|1.3|v|4.1|0.3
banana|Bananas|5|bananas|90|Fruit and veg|95|1.1|v|21|0.3
apple|Apples|6|apples|130|Fruit and veg|70|0.4|v|16|0.2
bread|Bread|20|slices|90|Bakery|90|4||16|0.9
wraps|Wraps|8|wraps|130|Bakery|180|5||30|4.2
milk|Milk|2272|ml|165|Fridge|47|3.5||4.8|1.7
yogurt|Natural yogurt|500|g|90|Fridge|65|5||6.5|2.1
cheese|Cheddar|350|g|260|Fridge|410|25||0.1|34.5
eggs|Eggs|12|eggs|260|Fridge|75|7||0.1|5.2
tofu|Firm tofu|300|g|160|Fridge|125|13||1.5|7.4
chicken|Boneless chicken thighs|600|g|420|Fridge|150|19||0|8.2
mince|Turkey mince|500|g|330|Fridge|125|22||0|4
peas|Frozen peas|900|g|160|Freezer|80|6|v|10|1
spinach|Frozen spinach|900|g|180|Freezer|25|3|v|0.8|0.6
corn|Frozen sweetcorn|900|g|170|Freezer|85|3|v|15|1.2
broccoli|Frozen broccoli|900|g|150|Freezer|33|3|v|2.8|0.6
peppers|Frozen sliced peppers|500|g|130|Freezer|27|1|v|4.6|0.3
berries|Frozen mixed berries|500|g|230|Freezer|45|1|v|8|0.2
fish|Frozen white fish fillets|520|g|330|Freezer|78|17||0|0.9
oats|Porridge oats|1000|g|125|Cupboard|370|11||60|7.5
oatdrink|Oat drink|1000|ml|99|Cupboard|45|1||6.6|1.5
rice|Rice|1000|g|130|Cupboard|355|7||78|1.1
pasta|Pasta|500|g|85|Cupboard|340|12||69|1.5
noodles|Noodles (no egg)|250|g|100|Cupboard|340|12||69|1.4
lentils|Dried red lentils|500|g|130|Cupboard|350|24|p|56|1.7
chickpeas|Tinned chickpeas (drained)|240|g|55|Cupboard|120|7|p|16|2.4
kidney|Tinned kidney beans (drained)|240|g|55|Cupboard|105|8|p|14|0.6
beans|Baked beans|400|g|50|Cupboard|80|4.7|p|12.5|0.4
tomatoes|Tinned chopped tomatoes|400|g|50|Cupboard|22|1.2|v|3.6|0.1
coconut|Light coconut milk|400|ml|90|Cupboard|75|0.8||1.6|7.2
tuna|Tinned tuna (drained)|110|g|85|Cupboard|110|25||0|1
sardines|Sardines in tomato sauce|120|g|65|Cupboard|160|17||1.4|9.6
pb|Peanut butter|340|g|150|Cupboard|600|25||13|49
stock|Vegetable stock cubes|10|stock cubes|70|Cupboard|25|1||2.6|1.1
soy|Soy sauce|150|ml|70|Cupboard|60|8||6.5|0.1
oil|Vegetable oil|1000|ml|199|Cupboard|828|0||0|92
curry|Curry powder|80|g|100|Cupboard|325|13||26|14
paprika|Smoked paprika|50|g|100|Cupboard|290|14||20|13
herbs|Dried mixed herbs|18|g|80|Cupboard|270|9||25|7
cumin|Ground cumin|40|g|90|Cupboard|375|18||34|18
gfbread|Gluten-free bread|12|slices|220|Bakery|100|2||17|2.2
gfveganbread|Gluten-free vegan bread|12|slices|270|Bakery|95|2||16|2
corntortillas|Corn tortillas|8|tortillas|180|Bakery|130|3||25|1.6
gfpasta|Gluten-free pasta|500|g|130|Cupboard|350|7||77|1.4
ricenoodles|Rice noodles|250|g|130|Cupboard|350|7||79|0.6
gfoats|Gluten-free oats|450|g|170|Cupboard|370|11||60|7.5
tamari|Gluten-free tamari soy sauce|150|ml|220|Cupboard|60|10||4.5|0.1
lfmilk|Lactose-free milk|1000|ml|130|Fridge|45|3.5||3.8|1.7
lfcheese|Lactose-free cheddar|200|g|230|Fridge|410|25||0.1|34.5
lfyogurt|Lactose-free yogurt|450|g|150|Fridge|60|5||5|2
dfcheese|Dairy-free cheese|200|g|230|Fridge|290|0.5||22|22
soyayogurt|Plain soya yogurt|500|g|140|Fridge|50|4||2.2|2.4
coconutyogurt|Coconut yogurt|350|g|220|Fridge|110|1||6|9
soyadrink|Soya drink|1000|ml|110|Cupboard|33|3.3||0.6|1.8
ricedrink|Rice drink|1000|ml|150|Cupboard|47|0.3||9.7|0.8
springonion|Spring onions|100|g|60|Fruit and veg|28|2|v|3.8|0.4
freshpeppers|Fresh peppers|450|g|180|Fruit and veg|28|1|v|4.8|0.3
cherrytomatoes|Cherry tomatoes|330|g|110|Fruit and veg|20|0.9|v|3.3|0.2
cucumber|Cucumber|330|g|90|Fruit and veg|15|0.7|v|2.4|0.1
salad|Salad leaves|120|g|100|Fruit and veg|18|1.5|v|1.7|0.3
rocket|Rocket|70|g|90|Fruit and veg|25|2.6|v|2|0.6
freshspinach|Fresh spinach|240|g|130|Fruit and veg|23|2.8|v|1.6|0.4
kale|Kale|200|g|100|Fruit and veg|35|3.4|v|1.4|1.3
celery|Celery|360|g|75|Fruit and veg|14|0.7|v|1.8|0.2
courgette|Courgettes|600|g|150|Fruit and veg|18|1.6|v|2|0.3
aubergine|Aubergine|280|g|90|Fruit and veg|22|1|v|2.8|0.3
mushrooms|Mushrooms|300|g|110|Fruit and veg|20|2.5|v|1|0.4
tenderstem|Tenderstem broccoli|200|g|170|Fruit and veg|35|3.5|v|3|0.5
cauliflower|Cauliflower|700|g|120|Fruit and veg|28|2.3|v|3.4|0.5
greenbeans|Green beans|220|g|110|Fruit and veg|28|1.9|v|3.2|0.4
asparagus|Asparagus|230|g|220|Fruit and veg|24|2.6|v|2|0.5
squash|Butternut squash|1000|g|150|Fruit and veg|42|1|v|8.2|0.1
beetroot|Cooked beetroot|250|g|80|Fruit and veg|45|1.7|v|8.2|0.1
leek|Leeks|500|g|140|Fruit and veg|27|1.6|v|3.9|0.4
pakchoi|Pak choi|250|g|120|Fruit and veg|15|1.5|v|1.6|0.2
beansprouts|Beansprouts|300|g|75|Fruit and veg|31|3|v|3.6|0.4
sugarsnaps|Sugar snap peas|160|g|130|Fruit and veg|38|3|v|4.8|0.2
fennel|Fennel|250|g|110|Fruit and veg|25|1.1|v|3|0.3
parsnip|Parsnips|500|g|80|Fruit and veg|70|1.7|v|12.3|1
radish|Radishes|200|g|70|Fruit and veg|16|0.7|v|2.2|0.2
avocado|Avocados|280|g|170|Fruit and veg|170|2|v|2|17
ginger|Fresh ginger|100|g|40|Fruit and veg|60|1.7||10|0.7
freshherbs|Fresh herbs|30|g|70|Fruit and veg|35|3||2.5|0.7
lemon|Lemons|4|lemons|90|Fruit and veg|8|0.1||1.4|0.1
lime|Limes|4|limes|100|Fruit and veg|8|0.1||1.4|0.1
pear|Pears|4|pears|160|Fruit and veg|82|0.6|v|17|0.2
orange|Oranges|5|oranges|170|Fruit and veg|68|1.4|v|13.5|0.2
satsuma|Satsumas|7|satsumas|150|Fruit and veg|36|0.7|v|7.5|0.1
strawberries|Strawberries|400|g|250|Fruit and veg|33|0.7|v|6|0.3
blueberries|Blueberries|150|g|180|Fruit and veg|55|0.7|v|11|0.3
raspberries|Raspberries|150|g|200|Fruit and veg|45|1.2|v|5.5|0.5
grapes|Grapes|500|g|200|Fruit and veg|68|0.6|v|15.4|0.2
mango|Mango|250|g|100|Fruit and veg|62|0.7|v|14|0.3
kiwi|Kiwis|6|kiwis|120|Fruit and veg|42|0.8|v|8|0.4
plum|Plums|6|plums|140|Fruit and veg|28|0.4|v|6|0.1
melon|Melon|700|g|220|Fruit and veg|32|0.7|v|7|0.1
peach|Peaches or nectarines|500|g|170|Fruit and veg|42|1|v|9|0.2
rye|Rye bread|10|slices|150|Bakery|108|3.5||18|0.9
pitta|Pittas|6|pittas|70|Bakery|150|6||29|0.7
gfpitta|Gluten-free pittas|4|pittas|260|Bakery|150|3||27|2.3
bagelthins|Wholemeal bagel thins|6|bagel thins|170|Bakery|113|4.5||19|1.2
greekyogurt|0% Greek yogurt|500|g|150|Fridge|57|10||4|0
skyr|Plain skyr|450|g|170|Fridge|62|11||4.2|0.1
feta|Feta|200|g|180|Fridge|250|16||1|20
mozzarella|Mozzarella|125|g|80|Fridge|170|20||1.5|9.5
cottagecheese|Low-fat cottage cheese|300|g|130|Fridge|75|11||4.5|1.4
ricotta|Ricotta|250|g|160|Fridge|140|8||4|10
halloumi|Light halloumi|225|g|240|Fridge|250|24||1.5|16.5
hardcheese|Vegetarian Italian-style hard cheese|200|g|280|Fridge|390|32||0.5|28.8
softcheese|Light soft cheese|200|g|120|Fridge|150|8||5|11
dfsoftcheese|Dairy-free soft cheese|170|g|220|Fridge|220|3||6|20
hummus|Reduced-fat hummus|200|g|120|Fridge|190|7||12|11
tempeh|Tempeh|200|g|250|Fridge|180|19||6|8
chickenbreast|Chicken breasts|600|g|480|Fridge|108|24||0|1.3
turkeysteak|Turkey breast steaks|400|g|400|Fridge|107|24||0|1.2
beefmince|Lean beef mince (5% fat)|500|g|500|Fridge|125|21||0|4.6
beefsteak|Lean beef steak|300|g|550|Fridge|130|22||0|4.6
pork|Pork tenderloin|450|g|450|Fridge|120|22||0|3.6
salmon|Salmon fillets|240|g|450|Fridge|208|20||0|14
smokedsalmon|Smoked salmon|100|g|330|Fridge|180|23||0.5|9.5
mackerel|Smoked mackerel|200|g|300|Fridge|310|20||0|25.5
trout|Trout fillets|240|g|450|Fridge|140|20||0|6.7
cod|Cod fillets|280|g|500|Fridge|80|18||0|0.8
haddock|Smoked haddock fillets|280|g|480|Fridge|85|19||0|0.9
prawns|Cooked prawns|180|g|350|Fridge|75|17||0.2|0.7
edamame|Frozen edamame beans|500|g|230|Freezer|125|11|p|6|5.5
quinoa|Quinoa|300|g|180|Cupboard|365|14||60|6
bulgur|Bulgur wheat|500|g|150|Cupboard|345|12||68|1.7
couscous|Couscous|500|g|130|Cupboard|350|13||70|1.8
barley|Pearl barley|500|g|100|Cupboard|350|9||72|1.6
granola|No-added-sugar granola|500|g|280|Cupboard|430|11||56|16
wheatbiscuits|Wholewheat breakfast biscuits|24|biscuits|180|Cupboard|69|2.3||13|0.4
oatcakes|Oatcakes|24|oatcakes|130|Cupboard|44|1.1||5.8|1.7
ricecakes|Plain rice cakes|16|rice cakes|80|Cupboard|29|0.6||6.1|0.2
popcorn|Popping corn|500|g|130|Cupboard|375|11||62|4.5
blackbeans|Tinned black beans (drained)|240|g|65|Cupboard|105|7|p|14|0.6
whitebeans|Tinned cannellini or butter beans (drained)|240|g|65|Cupboard|95|7|p|13|0.5
greenlentils|Tinned green lentils (drained)|240|g|75|Cupboard|95|8|p|13|0.6
puylentils|Ready-cooked puy lentils|250|g|170|Cupboard|150|11|p|20|1.9
passata|Passata|500|g|70|Cupboard|30|1.4|v|5|0.2
tomatopuree|Tomato purée|200|g|75|Cupboard|85|4.5||14|0.4
olives|Pitted olives|160|g|110|Cupboard|150|1||1|15.5
capers|Capers|100|g|130|Cupboard|25|2||2|0.6
apricots|Dried apricots|250|g|200|Cupboard|240|3.5||53|0.5
raisins|Raisins|500|g|150|Cupboard|300|3||69|0.5
dates|Dried dates|250|g|160|Cupboard|285|2.4||66|0.3
almonds|Almonds|200|g|220|Cupboard|600|21||7|52
walnuts|Walnuts|200|g|230|Cupboard|670|15||7|64
cashews|Cashews|200|g|240|Cupboard|580|18||20|47
peanuts|Unsalted peanuts|200|g|110|Cupboard|590|26||11|47
pumpkinseeds|Pumpkin seeds|150|g|170|Cupboard|575|30||9|46
chia|Chia seeds|150|g|190|Cupboard|440|17||4|31
sesameseeds|Sesame seeds|100|g|110|Cupboard|600|18||8|53
almondbutter|Almond butter|170|g|300|Cupboard|620|21||7|55
tahini|Tahini|300|g|270|Cupboard|620|20||6|56
sesameoil|Toasted sesame oil|250|ml|230|Cupboard|828|0||0|92
miso|White miso paste|150|g|250|Cupboard|190|11||24|5
honey|Honey|340|g|130|Cupboard|320|0||80|0
maple|Maple syrup|330|g|350|Cupboard|260|0||65|0
dijon|Dijon mustard|200|g|80|Cupboard|150|7||5|10.5
vinegar|Balsamic or wine vinegar|250|ml|130|Cupboard|50|0||11|0
harissa|Harissa paste|90|g|160|Cupboard|110|2.5||9|6
gochujang|Gochujang|200|g|280|Cupboard|200|5||42|1
sriracha|Sriracha|250|g|200|Cupboard|110|1.5||23|1
thaipaste|Vegan Thai green curry paste|190|g|180|Cupboard|110|2||9|6.5
pesto|Vegetarian basil pesto|190|g|130|Cupboard|400|5||6|39
dfpesto|Dairy-free basil pesto|190|g|250|Cupboard|400|4||6|39.5
cocoa|Cocoa powder|250|g|220|Cupboard|320|20||12|18.5
darkchocolate|Dark chocolate (70%)|100|g|130|Cupboard|580|8||34|43
chilli|Chilli powder or flakes|40|g|90|Cupboard|290|13||21|14
cinnamon|Ground cinnamon|40|g|90|Cupboard|250|4||29|1.5
coriander|Ground coriander|35|g|90|Cupboard|300|12||14|17
turmeric|Ground turmeric|45|g|90|Cupboard|310|10||47|4
butter|Butter|250|g|199|Fridge|745|0.6||0.6|82
spreadable|Spreadable butter|500|g|350|Fridge|680|0.5||0.5|75
dfspread|Dairy-free spread|500|g|200|Fridge|530|0.2||0.5|58.5
doublecream|Double cream|300|ml|150|Fridge|465|1.6||1.6|50
cremefraiche|Crème fraîche|300|ml|140|Fridge|300|2.2||2.5|31
eggnoodles|Egg noodles|250|g|100|Cupboard|350|12||69|2.6
wholegreek|Greek yogurt|500|g|150|Fridge|120|5||4.5|9
redleicester|Red Leicester|400|g|300|Fridge|400|24||0.1|33.7
parmesan|Parmesan and Grana Padano|200|g|350|Fridge|400|33||0.1|29.7
brie|Brie|200|g|170|Fridge|340|19||0.5|29
paneer|Paneer|225|g|220|Fridge|320|20||2|26
bacon|Bacon|300|g|250|Fridge|215|17||0.5|16
sausages|Pork sausages|400|g|250|Fridge|270|14||8|20
gammon|Gammon|750|g|450|Fridge|160|20||0.5|8.5
porkchops|Pork chops and loin steaks|700|g|450|Fridge|200|21||0|13
dicedpork|Diced pork|600|g|400|Fridge|120|22||0|3.6
wholechicken|Whole chicken|1500|g|500|Fridge|170|19||0|10.5
chickendrumsticks|Chicken drumsticks and legs|1000|g|270|Fridge|160|18||0|9.8
dicedbeef|Diced beef|400|g|500|Fridge|135|22||0|5.2
mince15|Beef mince|500|g|400|Fridge|200|19||0|13.8
tomato|Tomatoes|400|g|100|Fruit and veg|20|0.7|v|3.5|0.2
lettuce|Lettuce|400|g|80|Fruit and veg|14|1|v|1.7|0.3
sprouts|Brussels sprouts|500|g|100|Fruit and veg|43|3.4|v|4.5|0.8
swede|Swede|600|g|70|Fruit and veg|24|0.8|v|4.5|0.2
rawbeetroot|Fresh beetroot|500|g|100|Fruit and veg|38|1.7|v|7|0.1
shallots|Shallots|300|g|110|Fruit and veg|35|1.5|v|6.8|0.1
freshbroccoli|Fresh broccoli|350|g|80|Fruit and veg|33|3.5|v|3|0.5
freshchilli|Fresh chillies|60|g|60|Fruit and veg|30|1.8||4|0.4
mangetout|Mangetout|160|g|130|Fruit and veg|35|3.2|v|4.3|0.2
frozenonion|Frozen chopped onions|650|g|150|Freezer|38|1.1|v|7.7|0.1
frozengreenbeans|Frozen green beans|750|g|150|Freezer|28|1.9|v|3.2|0.4
chips|Frozen oven chips|1500|g|250|Freezer|150|2.3||24|4.5
frozenstrawberries|Frozen strawberries|350|g|200|Freezer|30|0.7|v|6|0.2
frozenblueberries|Frozen blueberries|350|g|230|Freezer|50|0.8|v|10|0.4
naan|Naan breads|2|naans|100|Bakery|350|11||59|7.5
bagels|Bagels|5|bagels|120|Bakery|230|9||45|1.4
garlicbread|Garlic bread|340|g|120|Freezer|340|8||42|15
flour|Plain flour|1500|g|85|Cupboard|350|10||74|1.3
selfraising|Self-raising flour|1500|g|85|Cupboard|345|10||72|1.3
breadflour|Bread flour|1500|g|140|Cupboard|355|12||72|1.6
cornflour|Cornflour|250|g|110|Cupboard|355|0.5||88|0.1
sugar|Sugar|1000|g|110|Cupboard|400|0||100|0
icingsugar|Icing sugar|500|g|140|Cupboard|398|0||99.5|0
bakingpowder|Baking powder|170|g|120|Cupboard|100|5||20|0
bicarb|Bicarbonate of soda|200|g|110|Cupboard|0|0||0|0
salt|Salt|750|g|65|Cupboard|0|0||0|0
blackpepper|Ground black pepper|50|g|130|Cupboard|260|11||39|3.3
garlicgranules|Garlic granules|50|g|90|Cupboard|340|16||63|0.8
oliveoil|Olive oil|500|ml|450|Cupboard|828|0||0|92
spaghetti|Spaghetti|500|g|75|Cupboard|350|12||71|1.5
lasagne|Lasagne sheets|375|g|90|Cupboard|350|12||71|1.5
gnocchi|Gnocchi|500|g|120|Cupboard|165|4||35|0.5
paella|Risotto and paella rice|500|g|150|Cupboard|350|7||78|1
drychickpeas|Dried chickpeas|1000|g|250|Cupboard|350|20|p|50|5.4
greendrylentils|Dried green lentils|500|g|150|Cupboard|340|24|p|50|1.6
splitpeas|Dried split peas|500|g|110|Cupboard|340|23|p|53|1.8
blackeyebeans|Tinned black-eye beans (drained)|240|g|65|Cupboard|100|7|p|14|0.6
tinnedcorn|Tinned sweetcorn (drained)|165|g|60|Cupboard|80|2.7|v|14.5|1
tinnedpeas|Tinned peas (drained)|180|g|50|Cupboard|70|5|v|9.5|0.7
pastasauce|Tomato pasta sauce|500|g|90|Cupboard|45|1.3||6.8|1.2
currypaste|Red Thai curry paste|200|g|180|Cupboard|120|2||10|7.5
ketchup|Tomato ketchup|460|g|120|Cupboard|100|1.2||23|0.1
mayo|Mayonnaise|500|g|160|Cupboard|700|1||1.5|76.5
gravy|Gravy granules|300|g|130|Cupboard|400|5||58|16
stuffing|Stuffing mix|170|g|80|Cupboard|350|10||65|4
jam|Jam|454|g|110|Cupboard|250|0.4||61|0
muesli|Muesli|1000|g|220|Cupboard|365|10||63|6.5
cornflakes|Corn flakes|500|g|120|Cupboard|378|7||84|0.9
crackers|Cream crackers|300|g|80|Cupboard|440|9||68|14
almonddrink|Almond drink|1000|ml|130|Cupboard|15|0.5||0.3|1.2
groundalmonds|Ground almonds|150|g|200|Cupboard|610|24||7|53
coconutmilkfull|Coconut milk|400|ml|90|Cupboard|180|1.5||2.5|18
turmericroot|Fresh turmeric|100|g|120|Fruit and veg|60|1||11|0.8
coffee|Instant coffee|100|g|250|Cupboard|100|14||10|0.2
lamblegjoint|Lamb leg joint|2000|g|1300|Fridge|200|19||0|13.8
lambsteak|Lamb steaks and chops|200|g|450|Fridge|190|20||0|12.2
chickenwings|Chicken wings|1000|g|280|Fridge|190|18||0|13
cookedchicken|Cooked chicken|200|g|250|Fridge|120|24||0.5|2.4
porkjoint|Pork roasting joint|1500|g|700|Fridge|180|20||0|11
lambmince|Lamb mince|500|g|500|Fridge|200|18||0|14.2
dicedlamb|Diced lamb|400|g|650|Fridge|190|20||0|12.2
mascarpone|Mascarpone|250|g|180|Fridge|400|4||4|41
grapefruit|Grapefruit|3|grapefruit|150|Fruit and veg|45|0.8|v|9.5|0.1
frozenraspberries|Frozen raspberries|300|g|230|Freezer|40|1.2|v|5|0.4
frozenblackberries|Frozen blackberries|350|g|230|Freezer|35|1|v|5.2|0.2
sardinesoil|Sardines in oil|120|g|70|Cupboard|210|23||0|13
tinnedmackerel|Tinned mackerel|125|g|110|Cupboard|210|16||1|15.8
tinnedpotato|Tinned new potatoes (drained)|345|g|60|Cupboard|60|1.3||13|0.1
tinnedcarrot|Tinned carrots (drained)|180|g|40|Cupboard|22|0.5|v|4|0.2
chickenstock|Chicken stock cubes|10|stock cubes|100|Cupboard|25|1||2.6|1.1
beefstock|Beef stock cubes|10|stock cubes|100|Cupboard|25|1||2.6|1.1
oniongranules|Onion granules|50|g|90|Cupboard|340|9||67|1
garlicpuree|Garlic purée|90|g|110|Cupboard|200|4||14|13.5
peppercorns|Black peppercorns|100|g|200|Cupboard|260|11||39|3.3
cranberrysauce|Cranberry sauce|200|g|100|Cupboard|180|0.2||44|0.1
mintsauce|Mint sauce|180|g|120|Cupboard|100|1||22|0.3
applesauce|Apple sauce|280|g|100|Cupboard|110|0.2||26.5|0.1
mixednuts|Mixed nuts|200|g|200|Cupboard|610|18||10|54`;

export const INGREDIENTS: Record<string, Ingredient> = Object.fromEntries(
  ROWS.trim().split("\n").map((row) => {
    const [id, name, pack, unit, price, aisle, kcal, protein, veg, carbs, fat] = row.split("|");
    return [id, {
      id, name, pack: +pack, unit, price: +price, aisle, kcal: +kcal, protein: +protein, veg: veg as Ingredient["veg"], carbs: +carbs, fat: +fat,
    }];
  }),
);
/** Types we used to list by themselves, now part of a generic item. Saved food needs can still name them. */
export const MERGED: Record<string, string> = { redonion: "onion", newpotato: "potato", basmati: "rice", brownrice: "rice" };
export const AISLES = ["Fruit and veg", "Bakery", "Fridge", "Freezer", "Cupboard", "From your recipes"];

/**
 * Ingredients from people's own recipes that aren't in the list above. The id says it all ("my:g:beef mince"), so there's
 * nothing to look up. We don't know what they cost or contain: the price, per 100g, 100ml or item, is for the user to add.
 */
export const customId = (kind: "g" | "ml" | "item", name: string) => `my:${kind}:${name.toLowerCase()}`;
const CUSTOM = /^my:(g|ml|item):(.{1,60})$/;
export const isCustom = (id: string) => CUSTOM.test(id);
export const isIngredient = (id: string) => Object.hasOwn(INGREDIENTS, id) || isCustom(id) || /^item-[0-9a-f]{8}$/.test(id) || /^shop-\d{1,9}$/.test(id);
/** The id for one exact product: its row in the `products` table. */
export const productId = (id: number) => `shop-${id}`;
/** The generic item an id counts as: itself, unless it's an exact product. */
export const baseId = (id: string, items: Items) => items[id]?.of ?? id;
export function ingredient(id: string, items: Items): Ingredient {
  const m = CUSTOM.exec(id);
  if (!m) return INGREDIENTS[id] ?? items[id];
  const unit = m[1] === "item" ? "" : m[1];
  const name = m[2][0].toUpperCase() + m[2].slice(1);
  return { id, name, pack: unit ? 100 : 1, unit, price: 0, aisle: "From your recipes", kcal: 0, protein: 0, veg: "" };
}
export const customIn = (x: Recipe) => Object.keys(x.uses).filter(isCustom);

/** `id` is what's used, or "" when it's left out, and `from` is what the recipe says. `mine` is when the user chose that (lib/exchanges.ts). */
export type Part = { id: string; from: string; q: number; mine?: boolean };
export type Recipe = {
  id: string; name: string; slot: Slot; mins?: number; uses: Record<string, number>; steps: string[]; changes?: string[];
  /** The rest is for people's own recipes (lib/recipes.ts). `portion` is in grams; `lines` are the ingredients as typed. */
  own?: boolean; /** The owner's, which everyone gets. */ shared?: boolean; portion?: number; lines?: { id: string; /** the generic item, when `id` is an exact product */ food?: string; name: string; unit: Unit; qty: number; /** how much of `id`, in its own unit */ q: number; from?: string; mine?: boolean }[];
  /** Only on a menu: each ingredient the recipe came with, and what's used for it. */
  parts?: Part[];
  /** Only on a menu: foods the user added (lib/exchanges.ts), for one portion. They're in `uses` too, but not in `parts` or `lines`. */
  added?: { id: string; q: number }[];
  /** Ingredients we can't check against the household's food needs. */
  unchecked?: string[];
  rating?: Rating;
  /** What people chose for their own. Get any recipe's from categoryOf (lib/categories.ts). */
  category?: string;
};
/** What someone thinks of a meal, best first. Plans never pick a "no", and an "ok" is marked on the week in case they'd rather swap it. */
export const RATINGS = ["love", "like", "ok", "no"] as const;
export type Rating = (typeof RATINGS)[number];
/** By recipe id. Meals nobody has rated aren't in it. */
export type Ratings = Record<string, Rating>;
/** The recipes one household can eat, by id, with ingredients already swapped (menuFor in lib/needs.ts). */
export type Menu = Map<string, Recipe>;

export const RECIPES: Recipe[] = [
  r("breakfast", "banana-porridge", "Peanut Banana Porridge", 8, { oats: 60, oatdrink: 200, banana: 1, pb: 15 },
    "Put the oats and oat drink in a small pan with a splash of water.",
    "Bring to a gentle simmer and cook for 5 minutes, stirring often, until thick and creamy. Add more water if it gets too stiff.",
    "Slice the banana. Spoon the porridge into a bowl and top with the banana and peanut butter."),
  r("breakfast", "overnight-oats", "Berry Overnight Oats", 5, { oats: 60, milk: 100, yogurt: 100, berries: 80 },
    "Put the oats, milk and yogurt in a jar or tub with a lid and stir well.",
    "Stir in the berries, still frozen.",
    "Cover and leave in the fridge overnight, or for at least 6 hours. Stir and eat cold."),
  r("breakfast", "apple-porridge", "Grated Apple Porridge", 10, { oats: 60, milk: 250, apple: 1 },
    "Grate the apple, skin and all, and keep a little back for the top.",
    "Put the rest in a pan with the oats and milk. Bring to a gentle simmer and cook for 6 minutes, stirring often, until thick.",
    "Spoon into a bowl and top with the raw apple."),
  r("breakfast", "eggs-spinach", "Eggs and Spinach on Toast", 10, { eggs: 2, bread: 2, spinach: 80, oil: 3 },
    "Cook the spinach in a non-stick pan over a medium heat for 4 to 5 minutes, until it's hot and the water has gone. Put the bread on to toast.",
    "Push the spinach to one side and add the oil. Crack in the eggs and fry for 3 minutes, or beat them first and scramble for 2.",
    "Pile the spinach and eggs onto the toast."),
  r("breakfast", "beans-toast", "Beans on Toast", 6, { beans: 200, bread: 2 },
    "Heat the beans in a pan over a low heat for 4 to 5 minutes, stirring now and then, until they're bubbling.",
    "Toast the bread.",
    "Spoon the beans over the toast."),
  r("breakfast", "berry-smoothie", "Berry Oat Smoothie", 4, { oats: 45, oatdrink: 250, berries: 80, banana: 1 },
    "Put the oats and oat drink in a blender and leave for a minute to soften.",
    "Add the frozen berries and the peeled banana and blend for about a minute, until smooth.",
    "Leave for 2 minutes to thicken. Add a splash of water if it's too thick to drink."),
  r("breakfast", "yogurt-oats", "Yogurt With Apple and Toasted Oats", 7, { yogurt: 200, oats: 45, apple: 1 },
    "Toast the oats in a dry pan over a medium heat for 3 to 4 minutes, stirring, until they smell nutty. Tip them out so they don't burn.",
    "Core and chop the apple.",
    "Layer the yogurt, apple and oats in a bowl."),
  // the next two, and the last two lunches, suit nearly every allergy
  r("breakfast", "apple-rice", "Creamy Apple Rice", 25, { rice: 60, milk: 250, apple: 1 },
    "Put the rice and milk in a pan with a good splash of water and bring to a gentle simmer.",
    "Cook over a low heat for 20 minutes, stirring often so it doesn't stick, until the rice is soft. Add more water if it dries out.",
    "Grate in the apple, stir through and serve warm."),
  r("breakfast", "potato-hash", "Potato, Pea and Cabbage Hash", 20, { potato: 250, onion: 60, cabbage: 80, peas: 60, oil: 8 },
    "Cut the potato into 1cm cubes. Microwave in a covered bowl with a splash of water for 5 minutes, then drain.",
    "Chop the onion and shred the cabbage.",
    "Heat the oil in a frying pan and fry the potato and onion for 8 minutes, turning now and then, until golden.",
    "Add the cabbage and peas and cook for 5 more minutes, until the cabbage is tender and the peas are hot."),

  r("lunch", "lentil-soup", "Carrot and Lentil Soup With Toast", 30, { lentils: 60, carrot: 150, onion: 80, stock: 0.5, curry: 2, bread: 2, oil: 5 },
    "Chop the onion and dice the carrot. Cook them gently in the oil in a large pan for 5 minutes, until the onion is soft.",
    "Stir in the curry powder for 1 minute.",
    "Rinse the lentils and add them with the stock cube and 400ml water per person. Bring to the boil, then simmer for 20 minutes, until the lentils and carrots are soft.",
    "Mash or blend until as smooth as you like, adding water if it's too thick.",
    "Toast the bread and serve it with the soup."),
  r("lunch", "chickpea-wrap", "Chickpea Slaw Wraps", 10, { wraps: 2, chickpeas: 120, cabbage: 60, carrot: 60, yogurt: 40, curry: 1 },
    "Shred the cabbage finely and grate the carrot.",
    "Roughly mash the chickpeas with the yogurt and curry powder.",
    "Stir the cabbage and carrot into the chickpeas.",
    "Spoon down the middle of the wraps, fold in the ends and roll up tightly."),
  r("lunch", "tuna-jacket", "Tuna and Sweetcorn Jacket Potato", 15, { potato: 300, tuna: 55, corn: 80, yogurt: 30, cabbage: 50 },
    "Prick the potato all over with a fork. Microwave on high for 8 to 10 minutes, turning halfway, until soft in the middle. More than one will take longer.",
    "Cook the sweetcorn in boiling water for 3 minutes and drain well.",
    "Mix the tuna, sweetcorn and yogurt.",
    "Shred the cabbage finely.",
    "Split the potato, fill with the tuna mix and serve with the cabbage."),
  r("lunch", "bean-rice-bowl", "Smoky Bean and Corn Rice Bowl", 20, { rice: 75, kidney: 120, corn: 80, peppers: 80, paprika: 2, oil: 5 },
    "Cook the rice in plenty of boiling water as the packet says, usually 10 to 12 minutes, then drain.",
    "Meanwhile, heat the oil in a frying pan and fry the peppers and sweetcorn for 6 minutes, until they start to brown.",
    "Add the beans and paprika with a splash of water and cook for 3 minutes, until hot through.",
    "Spoon over the rice."),
  r("lunch", "bean-jacket", "Cheesy Bean Jacket Potato", 15, { potato: 300, beans: 200, cheese: 25, cabbage: 50 },
    "Prick the potato all over with a fork. Microwave on high for 8 to 10 minutes, turning halfway, until soft in the middle. More than one will take longer.",
    "Heat the beans in a pan for 4 minutes, until bubbling.",
    "Shred the cabbage and grate the cheese.",
    "Split the potato, fill with the beans and top with the cheese. Serve with the cabbage."),
  r("lunch", "egg-rice", "Egg Fried Rice", 20, { rice: 75, eggs: 2, peas: 80, carrot: 50, soy: 10, oil: 5 },
    "Cook the rice in plenty of boiling water as the packet says, then drain well. Spread it on a plate for a few minutes to steam dry, and use it straight away.",
    "Dice the carrot small. Heat the oil in a wok or large frying pan and fry the carrot for 3 minutes, then add the peas for 2 more.",
    "Beat the eggs, pour them in and stir until just scrambled.",
    "Add the rice and soy sauce and fry over a high heat for 3 minutes, until everything is piping hot."),
  r("lunch", "sardine-toast", "Sardines and Spinach on Toast", 8, { sardines: 120, bread: 2, spinach: 80 },
    "Cook the spinach in a pan over a medium heat for 4 minutes, until it's hot and the water has gone.",
    "Put the bread on to toast.",
    "Mash the sardines and their sauce into the spinach and heat for 2 minutes, until piping hot.",
    "Pile onto the toast."),
  r("lunch", "minestrone", "Cupboard Minestrone", 25, { pasta: 50, kidney: 80, tomatoes: 200, carrot: 80, onion: 50, cabbage: 60, stock: 0.5, herbs: 1, bread: 1, oil: 5 },
    "Chop the onion and dice the carrot. Cook them in the oil in a large pan for 5 minutes, until starting to soften.",
    "Add the tomatoes, stock cube, herbs and 250ml water per person and bring to the boil.",
    "Stir in the pasta and beans and simmer for 8 minutes, stirring now and then so the pasta doesn't stick.",
    "Shred the cabbage, add it and simmer for 4 more minutes, until the pasta is tender.",
    "Serve with the bread."),
  r("lunch", "peanut-noodles", "Peanut Noodle Salad", 12, { noodles: 65, pb: 25, soy: 10, cabbage: 80, carrot: 80 },
    "Cook the noodles as the packet says, then drain and rinse under the cold tap.",
    "Mix the peanut butter and soy sauce, then loosen with a little hot water until it's like single cream.",
    "Shred the cabbage and grate the carrot.",
    "Toss everything together until the noodles are coated."),
  r("lunch", "potato-salad", "Warm Chickpea and Potato Salad", 20, { potato: 250, chickpeas: 120, peas: 60, carrot: 60, oil: 8 },
    "Cut the potato into 2cm cubes. Boil for 10 to 12 minutes, until tender, adding the peas for the last 3.",
    "Drain and leave to steam dry for a minute.",
    "Rinse the chickpeas and grate the carrot.",
    "Toss everything with the oil while the potato is still warm."),
  r("lunch", "carrot-rice-soup", "Carrot, Lentil and Rice Soup", 30, { carrot: 200, onion: 80, lentils: 40, rice: 50, stock: 0.5, oil: 5 },
    "Chop the onion and dice the carrot. Cook them gently in the oil in a large pan for 5 minutes, until the onion is soft.",
    "Rinse the lentils and rice and add them with the stock cube and 500ml water per person.",
    "Bring to the boil, then simmer for 20 minutes, stirring now and then, until everything is soft.",
    "Add a splash more water if it's too thick. Eat it as it is, or blend until smooth."),

  r("dinner", "dal", "Red Lentil and Spinach Dal", 35, { lentils: 80, rice: 75, onion: 80, spinach: 80, tomatoes: 130, curry: 4, garlic: 1, oil: 7 },
    "Chop the onion and fry it in the oil in a large pan for 8 minutes, until golden.",
    "Crush the garlic and stir it in with the curry powder for 1 minute.",
    "Rinse the lentils and add them with the tomatoes and 300ml water per person. Simmer for 20 minutes, stirring now and then, until soft and thick.",
    "Meanwhile, cook the rice as the packet says and drain.",
    "Stir the spinach into the dal and cook for 3 minutes, until hot through. Serve with the rice."),
  r("dinner", "chickpea-curry", "Coconut Chickpea Curry", 25, { chickpeas: 120, coconut: 130, tomatoes: 130, spinach: 80, onion: 80, rice: 75, curry: 4, garlic: 1, oil: 5 },
    "Put the rice on to cook as the packet says.",
    "Chop the onion and cook it in the oil in a large pan for 6 minutes, until soft.",
    "Crush the garlic and stir it in with the curry powder for 1 minute.",
    "Add the tomatoes, coconut milk and drained chickpeas. Simmer for 12 minutes, until slightly thickened.",
    "Stir in the spinach and cook for 3 minutes, until hot through. Drain the rice and serve."),
  r("dinner", "bean-chilli", "Smoky Bean Chilli", 30, { kidney: 120, tomatoes: 200, peppers: 80, onion: 80, rice: 75, paprika: 3, garlic: 1, oil: 5 },
    "Chop the onion. Fry it with the peppers in the oil in a large pan for 6 minutes, until soft.",
    "Crush the garlic and stir it in with the paprika for 1 minute.",
    "Add the tomatoes and drained beans with a splash of water. Simmer for 20 minutes, stirring now and then, until thick.",
    "Meanwhile, cook the rice as the packet says and drain.",
    "Spoon the chilli over the rice."),
  r("dinner", "lentil-bolognese", "Lentil Bolognese", 35, { pasta: 90, lentils: 60, tomatoes: 200, carrot: 80, onion: 80, garlic: 1, herbs: 1, oil: 5 },
    "Finely chop the onion and carrot. Cook them in the oil in a large pan for 6 minutes, until soft.",
    "Crush the garlic and stir it in with the herbs for 1 minute.",
    "Rinse the lentils and add them with the tomatoes and 150ml water per person. Simmer for 25 minutes, stirring often, until the lentils are soft. Add more water if it sticks.",
    "When there are about 12 minutes left, boil the pasta as the packet says, then drain.",
    "Toss the pasta through the sauce."),
  r("dinner", "tofu-stirfry", "Tofu and Broccoli Stir-Fry", 20, { tofu: 150, noodles: 65, broccoli: 100, peppers: 80, soy: 15, garlic: 1, oil: 7 },
    "Wrap the tofu in kitchen paper and press it for a few minutes to squeeze out the water, then cut into cubes.",
    "Cook the noodles as the packet says and drain.",
    "Heat the oil in a wok or large frying pan and fry the tofu for 6 to 8 minutes, turning, until crisp and golden. Lift it out.",
    "Add the broccoli and peppers and stir-fry over a high heat for 6 minutes, until hot and tender. Crush in the garlic for the last minute.",
    "Return the tofu with the noodles and soy sauce and toss for 1 minute."),
  r("dinner", "peanut-stew", "Sweet Potato and Peanut Stew", 35, { sweetpotato: 200, pb: 30, tomatoes: 200, chickpeas: 120, spinach: 80, onion: 80, stock: 0.5 },
    "Chop the onion and cut the sweet potato into 2cm cubes, peeled if you like.",
    "Put them in a large pan with the tomatoes, stock cube and 150ml water per person. Bring to the boil, cover and simmer for 20 minutes, until the sweet potato is tender.",
    "Mix the peanut butter with a few spoonfuls of the hot sauce to loosen it, then stir it in.",
    "Add the drained chickpeas and spinach and cook for 5 more minutes, until piping hot."),
  r("dinner", "roots-traybake", "Roast Root and Chickpea Traybake", 45, { potato: 200, sweetpotato: 150, carrot: 100, chickpeas: 120, onion: 80, paprika: 3, oil: 10 },
    "Heat the oven to 200°C (180°C fan).",
    "Cut the potato, sweet potato and carrot into 2cm chunks and the onion into wedges.",
    "Toss them on a large tray with the oil and paprika, spread out in one layer, and roast for 25 minutes.",
    "Drain the chickpeas, stir them in and roast for 12 more minutes, until the vegetables are tender and browned."),
  r("dinner", "frittata", "Potato and Pea Frittata", 30, { eggs: 3, potato: 200, peas: 80, onion: 80, cheese: 20, oil: 5 },
    "Cut the potato into 1cm cubes, boil for 8 minutes, until just tender, and drain.",
    "Chop the onion and fry it in the oil in an ovenproof frying pan for 5 minutes, until soft. Stir in the potato and peas for 2 minutes.",
    "Beat the eggs and pour them over. Cook over a low heat for 6 to 8 minutes, until set around the edge.",
    "Heat the grill. Sprinkle with grated cheese and grill for 3 minutes, until golden and set in the middle.",
    "Leave for 2 minutes, then cut into wedges."),
  r("dinner", "broccoli-pasta", "Broccoli Cheese Pasta", 20, { pasta: 90, broccoli: 120, cheese: 40, milk: 60, peas: 60 },
    "Boil the pasta in a large pan as the packet says, adding the broccoli and peas for the last 5 minutes.",
    "Grate the cheese.",
    "Drain the pasta and vegetables and return them to the pan over a low heat.",
    "Add the milk, then stir in the cheese a handful at a time, until it melts into a sauce that coats the pasta."),
  r("dinner", "chicken-traybake", "Chicken, Cabbage and Potato Traybake", 50, { chicken: 150, potato: 250, carrot: 100, cabbage: 100, onion: 60, paprika: 3, oil: 7 },
    "Heat the oven to 200°C (180°C fan).",
    "Cut the potato and carrot into 2cm chunks, and the onion and cabbage into wedges.",
    "Toss everything but the cabbage on a large tray with the oil and paprika. Spread it out, with the chicken on top, and roast for 25 minutes.",
    "Tuck in the cabbage, turning it in the juices.",
    "Roast for 15 more minutes, until the potatoes are tender, the chicken has no pink and its juices run clear."),
  r("dinner", "chicken-rice", "One-Pot Paprika Chicken and Rice", 40, { chicken: 150, rice: 75, peppers: 100, tomatoes: 130, onion: 80, paprika: 3, garlic: 1, stock: 0.5, oil: 5 },
    "Chop the onion and cut the chicken into bite-sized pieces.",
    "Heat the oil in a large pan with a lid. Brown the chicken, onion and peppers for 8 minutes.",
    "Crush in the garlic and stir in the paprika and rice for 1 minute.",
    "Add the tomatoes, stock cube and 200ml water per person and bring to the boil.",
    "Cover and simmer gently for 18 minutes, stirring once or twice, until the rice is soft and the chicken has no pink. Add a splash of water if it dries out.",
    "Leave to stand for 2 minutes with the lid on."),
  r("dinner", "cottage-pie", "Turkey Cottage Pie", 50, { mince: 125, potato: 250, carrot: 80, onion: 80, peas: 80, tomatoes: 100, stock: 0.5, oil: 5 },
    "Heat the oven to 200°C (180°C fan). Peel the potato, cut into chunks and boil for 15 minutes, until tender. Drain and mash.",
    "Meanwhile, chop the onion and dice the carrot. Fry them in the oil for 5 minutes, then add the mince and break it up until browned, about 5 minutes.",
    "Add the tomatoes, stock cube and a good splash of water. Simmer for 10 to 15 minutes, until thick.",
    "Stir in the peas and tip into an ovenproof dish.",
    "Spread the mash over the top and rough it up with a fork. Bake for 20 minutes, until golden and bubbling."),
  r("dinner", "turkey-wraps", "Turkey and Bean Wraps", 20, { mince: 100, kidney: 80, wraps: 2, peppers: 80, tomatoes: 100, cabbage: 50, paprika: 3, oil: 5 },
    "Heat the oil in a frying pan and brown the mince for 6 minutes, breaking it up, until no pink is left.",
    "Add the peppers and paprika and cook for 3 minutes.",
    "Stir in the tomatoes and drained beans. Simmer for 8 minutes, until thick enough not to run out of a wrap.",
    "Shred the cabbage and warm the wraps in a dry pan or the microwave.",
    "Fill the wraps with the mince and cabbage, fold in the ends and roll up."),
  r("dinner", "fish-wedges", "Fish, Wedges and Peas", 40, { fish: 130, potato: 300, peas: 120, paprika: 2, oil: 8 },
    "Heat the oven to 200°C (180°C fan).",
    "Cut the potato into wedges, skin on. Toss on a tray with most of the oil and the paprika, spread out and roast for 15 minutes.",
    "Turn the wedges and make room for the frozen fish. Brush it with the rest of the oil and roast for 20 more minutes, until it's white all through and flakes easily.",
    "Boil the peas for 3 minutes, drain and serve alongside."),
  r("dinner", "tuna-pasta", "Tuna and Tomato Pasta", 20, { pasta: 90, tuna: 55, tomatoes: 200, corn: 60, onion: 60, garlic: 1, herbs: 1, oil: 5 },
    "Put the pasta on to boil as the packet says.",
    "Chop the onion and cook it in the oil for 5 minutes, until soft. Crush in the garlic and stir for 1 minute.",
    "Add the herbs and tomatoes and simmer for 8 minutes.",
    "Stir in the sweetcorn and drained tuna and cook for 3 minutes, until piping hot.",
    "Drain the pasta and toss it through the sauce."),

  r("snack", "yogurt-berries", "Yogurt and Berries", 3, { yogurt: 125, berries: 80 },
    "Heat the frozen berries in the microwave for about a minute, until hot and juicy, then leave to cool a little.",
    "Spoon them over the yogurt."),
  r("snack", "cheese-apple", "Cheese and Apple", 3, { cheese: 30, apple: 1 },
    "Core the apple and cut it into wedges.",
    "Slice the cheese and eat it with the apple."),
  r("snack", "egg-toast", "Boiled Egg on Toast", 10, { eggs: 1, bread: 1 },
    "Lower the egg into boiling water and boil for 8 minutes, for a just-set yolk.",
    "Cool it under the cold tap, then peel and slice.",
    "Toast the bread and lay the egg on top."),
  r("snack", "banana-cookies", "Banana Oat Cookies", 20, { banana: 1, oats: 40 },
    "Heat the oven to 180°C (160°C fan) and line a tray with baking paper.",
    "Mash the banana until smooth and stir in the oats.",
    "Shape spoonfuls into small, flat rounds on the tray. They won't spread.",
    "Bake for 12 to 15 minutes, until golden at the edges. Cool on the tray for 5 minutes to firm up."),
  r("snack", "chickpea-dip", "Chickpea Dip With Carrot Sticks", 8, { chickpeas: 80, carrot: 100, garlic: 0.5, oil: 5 },
    "Drain and rinse the chickpeas and crush the garlic.",
    "Mash or blend them with the oil and a splash of water until as smooth as you like.",
    "Peel the carrots, cut into sticks and serve with the dip."),
  // suits nearly every allergy
  r("snack", "fruit-salad", "Apple and Banana Fruit Salad", 5, { apple: 0.5, banana: 0.5 },
    "Core the apple and peel the banana.",
    "Chop both into bite-sized pieces, mix together and eat straight away, before they brown."),
  ...PLAN_RECIPES,
  ...MORE_RECIPES,
];
export const recipesFor = (slot: Slot, menu: Menu) => [...menu.values()].filter((x) => x.slot === slot);

/** `prices` are the user's own, in their currency; `base` is the shared list, in pence, over the estimates above. */
export type Pricing = { currency: Currency; prices: Record<string, number>; base: Record<string, BasePrice>; items: Items };
export const packPrice = (id: string, p: Pricing) =>
  p.prices[id] ?? Math.round((p.base[id]?.price ?? ingredient(id, p.items).price) * CURRENCIES[p.currency].rate);
/** Custom ingredients with no price yet. Sums count them as nothing, so say so wherever a sum is shown. */
export const unpriced = (ids: string[], p: Pricing) => ids.filter((id) => isCustom(id) && p.prices[id] === undefined && !p.base[id]);
/** Whether we know enough about a recipe's cost and contents to plan it. */
export const plannable = (x: Recipe, p: Pricing) => !x.unchecked && !unpriced(Object.keys(x.uses), p).length;
/** The recipes a plan or suggestion may pick by itself: plannable, and not rated thumbs down. */
export const planPool = (slot: Slot, menu: Menu, p: Pricing) => recipesFor(slot, menu).filter((x) => x.rating !== "no" && plannable(x, p));

/** One person's share of the packs: what the food they eat is worth, not what the shop costs. `size` is their portion (lib/eaters.ts). */
export const costPerPerson = (x: Recipe, p: Pricing, size = 1) =>
  Math.round(size * Object.entries(x.uses).reduce((sum, [i, q]) => sum + (q / ingredient(i, p.items).pack) * packPrice(i, p), 0));

const DRIED = new Set(["lentils", "drychickpeas", "greendrylentils", "splitpeas"]);
/** Ingredients whose calories and protein we don't have, so nutrition() leaves them out. */
export const noNutrition = (x: Recipe, items: Items) => Object.keys(x.uses).filter((id) => isCustom(id) || items[id]?.hasNutrition === false);
/** For one person eating `size` of a recipe's portions. */
export function nutrition(recipes: Recipe[], items: Items, size = 1) {
  let kcal = 0, protein = 0, carbs = 0, fat = 0, veg = 0, pulses = 0;
  for (const x of recipes) {
    for (const [i, one] of Object.entries(x.uses)) {
      const q = one * size;
      const ing = ingredient(i, items);
      const weighed = ing.unit === "g" || ing.unit === "ml";
      const n = weighed ? q / 100 : q;
      kcal += n * ing.kcal;
      protein += n * ing.protein;
      carbs += n * (ing.carbs ?? 0);
      fat += n * (ing.fat ?? 0);
      if (ing.veg === "v") veg += weighed ? q / 80 : q;
      // dried pulses roughly double in weight once cooked
      if (ing.veg === "p") pulses += (DRIED.has(baseId(i, items)) ? q * 2 : q) / 80;
    }
  }
  return { kcal: Math.round(kcal / 10) * 10, protein: Math.round(protein), carbs: Math.round(carbs), fat: Math.round(fat), portions: Math.floor(veg + Math.min(1, pulses) + 0.05) };
}

/** `stock` is how much of `need` is at home already, so `packs` can be 0. */
export type ShopItem = { ing: Ingredient; need: number; stock: number; packs: number; each: number; cost: number };
/** `portions` is how many of a recipe's to make of each. Everything the recipes need, rounded up to whole packs, because that's what the till charges for. `stock` comes off first. */
export function shoppingList(menu: Menu, recipeIds: string[], portions: number, p: Pricing, stock: Record<string, number>): ShopItem[] {
  const need: Record<string, number> = {};
  for (const id of recipeIds) {
    for (const [i, q] of Object.entries(menu.get(id)?.uses ?? {})) need[i] = (need[i] ?? 0) + q * portions;
  }
  const ours = [...Object.values(INGREDIENTS), ...Object.values(p.items)].filter((ing) => need[ing.id]);
  const custom = Object.keys(need).filter(isCustom).sort().map((id) => ingredient(id, p.items));
  return [...ours, ...custom].map((ing) => {
    // a custom price is per 100g or 100ml, which isn't a pack to round up to; half an item still means buying one
    const exact = isCustom(ing.id) && ing.unit !== "";
    const had = stock[ing.id] ?? 0;
    const short = Math.max(0, need[ing.id] - had) / ing.pack;
    const packs = exact ? short : Math.max(0, Math.ceil(short - 1e-6));
    const each = packPrice(ing.id, p);
    return { ing, need: need[ing.id], stock: had, packs, each, cost: Math.round(packs * each) };
  });
}
export const shopTotal = (items: ShopItem[], have: Set<string>) =>
  items.reduce((sum, i) => sum + (have.has(i.ing.id) ? 0 : i.cost), 0);

export function money(minor: number, currency: Currency) {
  return new Intl.NumberFormat(CURRENCIES[currency].locale, { style: "currency", currency }).format(minor / 100);
}
/** `q` as people would measure it for a recipe: to the nearest 5g or 5ml, or half an item. */
export function toMeasure(q: number, unit: string) {
  const step = unit === "g" || unit === "ml" ? (q >= 20 ? 5 : 1) : 0.5;
  return Math.max(step, Math.round(q / step) * step);
}
export function amount(q: number, unit: string) {
  if (unit === "g" || unit === "ml") {
    return q >= 1000 ? `${+(q / 1000).toFixed(1)}${unit === "g" ? "kg" : q < 1050 ? " litre" : " litres"}` : `${Math.round(q)}${unit}`;
  }
  const n = +q.toFixed(1);
  return `${n} ${n <= 1 ? unit.replace(/s$/, "") : unit}`.trim();
}
