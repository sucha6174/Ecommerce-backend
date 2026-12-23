const { query } = require('../config/database');

async function findAll({ includeInactive = true } = {}, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const where = includeInactive ? '' : 'WHERE is_active = TRUE';
  const result = await exec(
    `SELECT id, name, description, rule_type, discount_type, discount_value,
            priority, stacking_behavior, condition_payload, starts_at, ends_at,
            is_active, created_at, updated_at
     FROM pricing_rules
     ${where}
     ORDER BY priority ASC, id ASC`
  );
  return result.rows;
}

async function findActiveForEvaluation(asOf = new Date(), client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, name, description, rule_type, discount_type, discount_value,
            priority, stacking_behavior, condition_payload, starts_at, ends_at,
            is_active, created_at, updated_at
     FROM pricing_rules
     WHERE is_active = TRUE
       AND (starts_at IS NULL OR starts_at <= $1)
       AND (ends_at IS NULL OR ends_at >= $1)
     ORDER BY priority ASC, id ASC`,
    [asOf.toISOString()]
  );
  return result.rows;
}

async function findById(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `SELECT id, name, description, rule_type, discount_type, discount_value,
            priority, stacking_behavior, condition_payload, starts_at, ends_at,
            is_active, created_at, updated_at
     FROM pricing_rules
     WHERE id = $1`,
    [id]
  );
  return result.rows[0] || null;
}

async function create(rule, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec(
    `INSERT INTO pricing_rules
       (name, description, rule_type, discount_type, discount_value, priority,
        stacking_behavior, condition_payload, starts_at, ends_at, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
     RETURNING id, name, description, rule_type, discount_type, discount_value,
               priority, stacking_behavior, condition_payload, starts_at, ends_at,
               is_active, created_at, updated_at`,
    [
      rule.name,
      rule.description || null,
      rule.ruleType,
      rule.discountType,
      rule.discountValue,
      rule.priority ?? 100,
      rule.stackingBehavior || 'STACKABLE',
      JSON.stringify(rule.conditionPayload || {}),
      rule.startsAt || null,
      rule.endsAt || null,
      rule.isActive !== undefined ? rule.isActive : true,
    ]
  );
  return result.rows[0];
}

async function update(id, fields, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const map = {
    name: 'name',
    description: 'description',
    ruleType: 'rule_type',
    discountType: 'discount_type',
    discountValue: 'discount_value',
    priority: 'priority',
    stackingBehavior: 'stacking_behavior',
    conditionPayload: 'condition_payload',
    startsAt: 'starts_at',
    endsAt: 'ends_at',
    isActive: 'is_active',
  };

  const setClauses = [];
  const params = [];
  let idx = 1;

  for (const [key, col] of Object.entries(map)) {
    if (fields[key] !== undefined) {
      if (key === 'conditionPayload') {
        setClauses.push(`${col} = $${idx++}::jsonb`);
        params.push(JSON.stringify(fields[key]));
      } else {
        setClauses.push(`${col} = $${idx++}`);
        params.push(fields[key]);
      }
    }
  }

  if (setClauses.length === 0) return findById(id, client);

  setClauses.push('updated_at = NOW()');
  params.push(id);

  const result = await exec(
    `UPDATE pricing_rules
     SET ${setClauses.join(', ')}
     WHERE id = $${idx}
     RETURNING id, name, description, rule_type, discount_type, discount_value,
               priority, stacking_behavior, condition_payload, starts_at, ends_at,
               is_active, created_at, updated_at`,
    params
  );
  return result.rows[0] || null;
}

async function remove(id, client = null) {
  const exec = client ? client.query.bind(client) : query;
  const result = await exec('DELETE FROM pricing_rules WHERE id = $1 RETURNING id', [id]);
  return result.rowCount > 0;
}

module.exports = {
  findAll,
  findActiveForEvaluation,
  findById,
  create,
  update,
  remove,
};
