const express = require('express');
const {
  createProduct,
  getProducts,
  getProductById,
  getSimilarProducts,
  updateProduct,
  requestPurchase,
  confirmSale,
  deleteProduct,
  getMyProducts,
} = require('../controllers/productController');
const protect = require('../middleware/authMiddleware');
const upload = require('../config/multer');
const validateUploadedImages = require('../middleware/validateUploadedImages');

const router = express.Router();

router.route('/').get(getProducts).post(protect, upload.array('images', 5), validateUploadedImages, createProduct);
router.route('/mine').get(protect, getMyProducts);
router.post('/:id/purchase', protect, requestPurchase);
router.post('/:id/confirm-sale', protect, confirmSale);
router.get('/:id/similar', getSimilarProducts);
router.route('/:id').get(getProductById).put(protect, updateProduct).delete(protect, deleteProduct);

module.exports = router;
