const categoryRepository = require('../repositories/category.repository');
const AppError = require('../utils/AppError');

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildCategoryTree(rows) {
  const byId = new Map();
  const roots = [];

  for (const row of rows) {
    byId.set(row.id, { ...row, children: [] });
  }

  for (const node of byId.values()) {
    if (node.parent_id && byId.has(node.parent_id)) {
      byId.get(node.parent_id).children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

async function listCategories({ format = 'nested' } = {}) {
  const rows = await categoryRepository.findAll();
  if (format === 'flat') return rows;
  return buildCategoryTree(rows);
}

async function getCategoryById(id) {
  const category = await categoryRepository.findById(id);
  if (!category) {
    throw AppError.notFound(`Category with id ${id} not found`, 'CATEGORY_NOT_FOUND');
  }
  return category;
}

async function createCategory({ name, slug, description, parent_id }) {
  const resolvedSlug = slug || slugify(name);
  const existing = await categoryRepository.findBySlug(resolvedSlug);
  if (existing) {
    throw AppError.conflict(`Category with slug "${resolvedSlug}" already exists`, null, 'DUPLICATE_SLUG');
  }

  if (parent_id !== undefined && parent_id !== null) {
    const parent = await categoryRepository.findById(parent_id);
    if (!parent) {
      throw AppError.badRequest(`Parent category with id ${parent_id} does not exist`, null, 'INVALID_PARENT');
    }
  }

  return categoryRepository.create({
    name,
    slug: resolvedSlug,
    description,
    parentId: parent_id ?? null,
  });
}

async function updateCategory(id, payload) {
  const existing = await categoryRepository.findById(id);
  if (!existing) {
    throw AppError.notFound(`Category with id ${id} not found`, 'CATEGORY_NOT_FOUND');
  }

  if (payload.parent_id !== undefined && payload.parent_id !== null) {
    if (payload.parent_id === id) {
      throw AppError.badRequest('A category cannot be its own parent', null, 'CYCLIC_CATEGORY');
    }
    const ancestors = await categoryRepository.findAncestorIds(payload.parent_id);
    if (ancestors.length === 0) {
      throw AppError.badRequest(`Parent category with id ${payload.parent_id} does not exist`, null, 'INVALID_PARENT');
    }
    if (ancestors.includes(id)) {
      throw AppError.badRequest('Cannot set a descendant category as parent (cycle detected)', null, 'CYCLIC_CATEGORY');
    }
  }

  return categoryRepository.update(id, {
    name: payload.name,
    slug: payload.slug,
    description: payload.description,
    parentId: payload.parent_id,
  });
}

async function deleteCategory(id) {
  const deleted = await categoryRepository.remove(id);
  if (!deleted) {
    throw AppError.notFound(`Category with id ${id} not found`, 'CATEGORY_NOT_FOUND');
  }
}

module.exports = {
  buildCategoryTree,
  listCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
};
