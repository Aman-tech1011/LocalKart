const express = require('express');
const { saveProduct, unsaveProduct, getSavedProducts } = require('../controllers/savedController');
const { getMyPurchases } = require('../controllers/productController');
const protect = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/me/purchases', protect, getMyPurchases);
router.get('/me/saved', protect, getSavedProducts);
router.route('/me/saved/:productId').post(protect, saveProduct).delete(protect, unsaveProduct);

module.exports = router;
