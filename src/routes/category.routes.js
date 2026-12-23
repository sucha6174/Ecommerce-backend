const express = require('express');
const categoryController = require('../controllers/category.controller');
const validate = require('../middleware/validate');
const {
  createCategorySchema,
  updateCategorySchema,
  categoryIdParamSchema,
  listCategoriesSchema,
} = require('../validators/category.validator');

const router = express.Router();

router.get('/', validate(listCategoriesSchema), categoryController.listCategories);
router.post('/', validate(createCategorySchema), categoryController.createCategory);
router.get('/:id', validate(categoryIdParamSchema), categoryController.getCategory);
router.put('/:id', validate(updateCategorySchema), categoryController.updateCategory);
router.patch('/:id', validate(updateCategorySchema), categoryController.updateCategory);
router.delete('/:id', validate(categoryIdParamSchema), categoryController.deleteCategory);

module.exports = router;
