const { withTransaction, closePool } = require('../config/database');
const logger = require('../config/logger');

async function seedDatabase() {
  return withTransaction(async (client) => {
    const existing = await client.query('SELECT COUNT(*)::int AS count FROM categories');
    if (existing.rows[0].count > 0) {
      logger.info('Database already seeded, skipping seed data');
      return { skipped: true };
    }

    // 1. Hierarchical Categories
    const electronics = await client.query(
      `INSERT INTO categories (name, slug, description, parent_id)
       VALUES ($1, $2, $3, NULL) RETURNING id`,
      ['Electronics', 'electronics', 'Consumer electronics and smart accessories']
    );
    const audio = await client.query(
      `INSERT INTO categories (name, slug, description, parent_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      ['Audio', 'audio', 'Headphones, earbuds, and portable speakers', electronics.rows[0].id]
    );
    const laptops = await client.query(
      `INSERT INTO categories (name, slug, description, parent_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      ['Laptops & Accessories', 'laptops-accessories', 'Keyboards, docks, and ultrabook gear', electronics.rows[0].id]
    );
    const apparel = await client.query(
      `INSERT INTO categories (name, slug, description, parent_id)
       VALUES ($1, $2, $3, NULL) RETURNING id`,
      ['Apparel', 'apparel', 'Everyday wear and athletic essentials']
    );
    const tees = await client.query(
      `INSERT INTO categories (name, slug, description, parent_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      ['T-Shirts', 't-shirts', 'Organic cotton and performance tees', apparel.rows[0].id]
    );

    // 2. Products
    const headphones = await client.query(
      `INSERT INTO products (category_id, name, slug, description, base_price, status)
       VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id`,
      [
        audio.rows[0].id,
        'AeroSound Pro Wireless Headphones',
        'aerosound-pro-wireless-headphones',
        'Active noise-cancelling over-ear headphones with 40-hour battery life and spatial audio.',
        '199.99',
      ]
    );
    const keyboard = await client.query(
      `INSERT INTO products (category_id, name, slug, description, base_price, status)
       VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id`,
      [
        laptops.rows[0].id,
        'KeyCraft 75% Mechanical Keyboard',
        'keycraft-75-mechanical-keyboard',
        'Hot-swappable wireless mechanical keyboard with CNC aluminum frame.',
        '129.00',
      ]
    );
    const shirt = await client.query(
      `INSERT INTO products (category_id, name, slug, description, base_price, status)
       VALUES ($1, $2, $3, $4, $5, 'active') RETURNING id`,
      [
        tees.rows[0].id,
        'Merino Comfort Crew Tee',
        'merino-comfort-crew-tee',
        'Breathable lightweight crew neck t-shirt designed for daily wear.',
        '39.99',
      ]
    );

    // 3. Variants + Inventory
    const variantsData = [
      {
        productId: headphones.rows[0].id,
        sku: 'ASP-BLK-STD',
        nameModifier: 'Matte Black / Standard',
        attributes: { color: 'Matte Black', edition: 'Standard' },
        priceAdjustment: '0.00',
        stockQuantity: 25,
      },
      {
        productId: headphones.rows[0].id,
        sku: 'ASP-SLV-ANC',
        nameModifier: 'Silver / Studio Edition',
        attributes: { color: 'Silver', edition: 'Studio' },
        priceAdjustment: '30.00',
        stockQuantity: 10,
      },
      {
        productId: keyboard.rows[0].id,
        sku: 'KC75-TAC-GRY',
        nameModifier: 'Space Gray / Tactile Switches',
        attributes: { color: 'Space Gray', switch: 'Tactile' },
        priceAdjustment: '0.00',
        stockQuantity: 15,
      },
      {
        productId: keyboard.rows[0].id,
        sku: 'KC75-LIN-BLK',
        nameModifier: 'Obsidian Black / Linear Switches',
        attributes: { color: 'Obsidian Black', switch: 'Linear' },
        priceAdjustment: '10.00',
        stockQuantity: 3,
      },
      {
        productId: shirt.rows[0].id,
        sku: 'MCT-NAV-M',
        nameModifier: 'Navy / Medium',
        attributes: { color: 'Navy', size: 'M' },
        priceAdjustment: '0.00',
        stockQuantity: 50,
      },
      {
        productId: shirt.rows[0].id,
        sku: 'MCT-NAV-XXL',
        nameModifier: 'Navy / XXL',
        attributes: { color: 'Navy', size: 'XXL' },
        priceAdjustment: '5.00',
        stockQuantity: 20,
      },
    ];

    for (const v of variantsData) {
      const inserted = await client.query(
        `INSERT INTO variants (product_id, sku, name_modifier, attributes, price_adjustment)
         VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id`,
        [v.productId, v.sku, v.nameModifier, JSON.stringify(v.attributes), v.priceAdjustment]
      );
      await client.query(
        `INSERT INTO inventory (variant_id, stock_quantity, reserved_quantity)
         VALUES ($1, $2, 0)`,
        [inserted.rows[0].id, v.stockQuantity]
      );
    }

    // 4. Data-driven Pricing Rules (hierarchical priority: SEASONAL -> CATEGORY -> BULK -> USER_TIER -> PROMO_CODE)
    const now = new Date();
    const startsAt = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const endsAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const rules = [
      {
        name: 'Winter Tech Event',
        description: '5% seasonal discount on active Electronics items',
        ruleType: 'SEASONAL',
        discountType: 'PERCENTAGE',
        discountValue: '5.00',
        priority: 10,
        stackingBehavior: 'STACKABLE',
        conditionPayload: { category_ids: [electronics.rows[0].id] },
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      },
      {
        name: 'Audio Category Spotlight',
        description: 'Flat $10 off Audio category products',
        ruleType: 'CATEGORY',
        discountType: 'FIXED_AMOUNT',
        discountValue: '10.00',
        priority: 20,
        stackingBehavior: 'STACKABLE',
        conditionPayload: { category_ids: [audio.rows[0].id] },
        startsAt: null,
        endsAt: null,
      },
      {
        name: 'Bulk Order 5+ Units',
        description: '10% off unit price when purchasing 5 or more units',
        ruleType: 'BULK',
        discountType: 'PERCENTAGE',
        discountValue: '10.00',
        priority: 30,
        stackingBehavior: 'STACKABLE',
        conditionPayload: { min_quantity: 5 },
        startsAt: null,
        endsAt: null,
      },
      {
        name: 'Silver Member Perk',
        description: '5% loyalty discount for silver tier shoppers',
        ruleType: 'USER_TIER',
        discountType: 'PERCENTAGE',
        discountValue: '5.00',
        priority: 40,
        stackingBehavior: 'STACKABLE',
        conditionPayload: { tiers: ['silver'] },
        startsAt: null,
        endsAt: null,
      },
      {
        name: 'Gold Member VIP',
        description: '15% loyalty discount for gold tier shoppers',
        ruleType: 'USER_TIER',
        discountType: 'PERCENTAGE',
        discountValue: '15.00',
        priority: 41,
        stackingBehavior: 'STACKABLE',
        conditionPayload: { tiers: ['gold'] },
        startsAt: null,
        endsAt: null,
      },
      {
        name: 'Promo SAVE10',
        description: 'Extra 10% off with promo code SAVE10',
        ruleType: 'PROMO_CODE',
        discountType: 'PERCENTAGE',
        discountValue: '10.00',
        priority: 50,
        stackingBehavior: 'STACKABLE',
        conditionPayload: { code: 'SAVE10' },
        startsAt: null,
        endsAt: null,
      },
      {
        name: 'Promo FLAT25',
        description: 'Flat $25 off per unit (min 2 units) — exclusive promo',
        ruleType: 'PROMO_CODE',
        discountType: 'FIXED_AMOUNT',
        discountValue: '25.00',
        priority: 55,
        stackingBehavior: 'EXCLUSIVE',
        conditionPayload: { code: 'FLAT25', min_quantity: 2 },
        startsAt: null,
        endsAt: null,
      },
    ];

    for (const r of rules) {
      await client.query(
        `INSERT INTO pricing_rules
           (name, description, rule_type, discount_type, discount_value, priority,
            stacking_behavior, condition_payload, starts_at, ends_at, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, TRUE)`,
        [
          r.name,
          r.description,
          r.ruleType,
          r.discountType,
          r.discountValue,
          r.priority,
          r.stackingBehavior,
          JSON.stringify(r.conditionPayload),
          r.startsAt,
          r.endsAt,
        ]
      );
    }

    logger.info('Seeded database with sample catalog, inventory, and pricing rules');
    return { skipped: false, categories: 5, products: 3, variants: variantsData.length, pricingRules: rules.length };
  });
}

if (require.main === module) {
  seedDatabase()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Seeding failed', { error: err.message });
      closePool().finally(() => process.exit(1));
    });
}

module.exports = { seedDatabase };
