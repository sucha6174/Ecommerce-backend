const productRepository = require('../repositories/product.repository');
const categoryRepository = require('../repositories/category.repository');
const variantRepository = require('../repositories/variant.repository');
const AppError = require('../utils/AppError');
const { formatMoney, toMoneyNumber } = require('../utils/money');

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function serializeProduct(row) {
  return {
    ...row,
    base_price: toMoneyNumber(row.base_price),
  };
}

function serializeVariant(row) {
  return {
    ...row,
    price_adjustment: toMoneyNumber(row.price_adjustment),
  };
}

async function listProducts({ page = 1, limit = 20, status, category_id, search }) {
  const { items, total } = await productRepository.findAll({
    page,
    limit,
    status,
    categoryId: category_id,
    search,
  });

  return {
    data: items.map(serializeProduct),
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getProductById(id) {
  const product = await productRepository.findById(id);
  if (!product) {
    throw AppError.notFound(`Product with id ${id} not found`, 'PRODUCT_NOT_FOUND');
  }
  const variants = await variantRepository.findByProductId(id);
  return {
    ...serializeProduct(product),
    variants: variants.map(serializeVariant),
  };
}

async function createProduct(payload) {
  const category = await categoryRepository.findById(payload.category_id);
  if (!category) {
    throw AppError.badRequest(
      `Category with id ${payload.category_id} does not exist`,
      null,
      'CATEGORY_NOT_FOUND'
    );
  }

  const slug = payload.slug || slugify(payload.name);
  const existing = await productRepository.findBySlug(slug);
  if (existing) {
    throw AppError.conflict(`Product with slug "${slug}" already exists`, null, 'DUPLICATE_SLUG');
  }

  const created = await productRepository.create({
    categoryId: payload.category_id,
    name: payload.name,
    slug,
    description: payload.description,
    basePrice: formatMoney(payload.base_price),
    status: payload.status || 'active',
  });

  return serializeProduct(created);
}

async function updateProduct(id, payload) {
  const existing = await productRepository.findById(id);
  if (!existing) {
    throw AppError.notFound(`Product with id ${id} not found`, 'PRODUCT_NOT_FOUND');
  }

  if (payload.category_id !== undefined) {
    const category = await categoryRepository.findById(payload.category_id);
    if (!category) {
      throw AppError.badRequest(
        `Category with id ${payload.category_id} does not exist`,
        null,
        'CATEGORY_NOT_FOUND'
      );
    }
  }

  const updated = await productRepository.update(id, {
    categoryId: payload.category_id,
    name: payload.name,
    slug: payload.slug,
    description: payload.description,
    basePrice: payload.base_price !== undefined ? formatMoney(payload.base_price) : undefined,
    status: payload.status,
  });

  return serializeProduct(updated);
}

async function deleteProduct(id) {
  const deleted = await productRepository.remove(id);
  if (!deleted) {
    throw AppError.notFound(`Product with id ${id} not found`, 'PRODUCT_NOT_FOUND');
  }
}

module.exports = {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
};
