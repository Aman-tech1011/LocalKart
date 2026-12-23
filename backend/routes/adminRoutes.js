const express = require('express');
const protect = require('../middleware/authMiddleware');
const {
  requireAdmin,
  getStats,
  getReports,
  resolveReport,
  removeListing,
} = require('../controllers/adminController');

const router = express.Router();

router.use(protect, requireAdmin);
router.get('/stats', getStats);
router.get('/reports', getReports);
router.patch('/reports/:id/resolve', resolveReport);
router.delete('/products/:id', removeListing);

module.exports = router;
