const express = require('express');
const {
  sendMessage, getMessages, blockUser, unblockUser, getBlockedUsers, reportUser,
} = require('../controllers/messageController');
const protect = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/', protect, sendMessage);
router.post('/block', protect, blockUser);
router.post('/unblock', protect, unblockUser);
router.post('/report', protect, reportUser);
router.get('/blocked', protect, getBlockedUsers);
router.get('/', protect, getMessages);

module.exports = router;
