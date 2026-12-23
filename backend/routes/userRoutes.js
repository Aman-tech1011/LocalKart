const express = require('express');
const { saveProduct, unsaveProduct, getSavedProducts } = require('../controllers/savedController');
const protect = require('../middleware/authMiddleware');

const router = express.Router();

router.get('/me/saved', protect, getSavedProducts);
router.route('/me/saved/:productId').post(protect, saveProduct).delete(protect, unsaveProduct);

module.exports = router;
