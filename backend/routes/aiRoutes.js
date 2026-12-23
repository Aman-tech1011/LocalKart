const express = require('express');
const { getFairPriceSuggestion, getListingDraft } = require('../controllers/aiController');
const protect = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/suggest-price', getFairPriceSuggestion);
// Draft generation costs an AI call, so it needs a logged-in seller.
router.post('/listing-draft', protect, getListingDraft);

module.exports = router;
