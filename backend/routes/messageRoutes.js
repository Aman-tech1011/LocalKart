const express = require('express');
const {
  sendMessage, getMessages, blockUser, unblockUser, getBlockedUsers, reportUser,
  markMessagesRead, getUnreadCount, uploadChatImage,
} = require('../controllers/messageController');
const protect = require('../middleware/authMiddleware');
const messageRateLimiter = require('../middleware/messageRateLimit');
const upload = require('../config/multer');
const validateUploadedImages = require('../middleware/validateUploadedImages');

const router = express.Router();

router.post('/', protect, messageRateLimiter, sendMessage);
router.post('/block', protect, blockUser);
router.post('/unblock', protect, unblockUser);
router.post('/report', protect, reportUser);
router.get('/blocked', protect, getBlockedUsers);
router.post('/upload', protect, messageRateLimiter, upload.array('image', 1), validateUploadedImages, uploadChatImage);
router.post('/read', protect, markMessagesRead);
router.get('/unread-count', protect, getUnreadCount);
router.get('/', protect, getMessages);

module.exports = router;
