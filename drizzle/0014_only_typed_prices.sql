-- Shared prices now come from the products table. Only the ones the owner typed stay here.
DELETE FROM `base_prices` WHERE `source` <> 'manual';
