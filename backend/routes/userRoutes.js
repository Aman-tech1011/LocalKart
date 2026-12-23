const express = require('express');
const { getSellerProfile } = require('../controllers/userController');
const { saveProduct, unsaveProduct, getSavedProducts } = require('../controllers/savedController');
const protect = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/me/saved', protect, getSavedProducts);
router.route('/me/saved/:productId').post(protect, saveProduct).delete(protect, unsaveProduct);
router.get('/:id/profile', getSellerProfile);

module.exports = router;
