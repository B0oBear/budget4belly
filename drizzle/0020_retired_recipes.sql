-- Eight recipes that were nearly the same as a cheaper one: plans and ratings move to the one we kept.
UPDATE `meals` SET `recipe_id` = 'peanut-butter-banana-toast' WHERE `recipe_id` = 'pb-toast';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'peanut-butter-banana-toast' WHERE `recipe_id` = 'pb-toast';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'pb-toast';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'apple-peanut-butter' WHERE `recipe_id` = 'apple-pb';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'apple-peanut-butter' WHERE `recipe_id` = 'apple-pb';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'apple-pb';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'roasted-chickpeas' WHERE `recipe_id` = 'roast-chickpeas';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'roasted-chickpeas' WHERE `recipe_id` = 'roast-chickpeas';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'roast-chickpeas';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'tuna-jacket' WHERE `recipe_id` = 'jacket-potato-tuna-sweetcorn';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'tuna-jacket' WHERE `recipe_id` = 'jacket-potato-tuna-sweetcorn';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'jacket-potato-tuna-sweetcorn';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'yogurt-berries' WHERE `recipe_id` = 'greek-yogurt-berries';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'yogurt-berries' WHERE `recipe_id` = 'greek-yogurt-berries';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'greek-yogurt-berries';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'yogurt-berries-seeds' WHERE `recipe_id` = 'berry-seed-yogurt-bowl';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'yogurt-berries-seeds' WHERE `recipe_id` = 'berry-seed-yogurt-bowl';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'berry-seed-yogurt-bowl';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'minestrone' WHERE `recipe_id` = 'minestrone-beans-pasta';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'minestrone' WHERE `recipe_id` = 'minestrone-beans-pasta';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'minestrone-beans-pasta';--> statement-breakpoint
UPDATE `meals` SET `recipe_id` = 'bean-chilli' WHERE `recipe_id` = 'three-bean-chilli-brown';--> statement-breakpoint
UPDATE OR IGNORE `ratings` SET `recipe_id` = 'bean-chilli' WHERE `recipe_id` = 'three-bean-chilli-brown';--> statement-breakpoint
DELETE FROM `ratings` WHERE `recipe_id` = 'three-bean-chilli-brown';
