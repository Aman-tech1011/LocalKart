const express = require('express');
const { getSellerProfile } = require('../controllers/userController');

const router = express.Router();

router.get('/:id/profile', getSellerProfile);

module.exports = router;
