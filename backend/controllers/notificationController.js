const mongoose = require('mongoose');
const Notification = require('../models/Notification');

const getNotifications = async (req, res) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user: req.user._id })
        .populate('actor', 'name')
        .sort({ createdAt: -1 })
        .limit(50),
      Notification.countDocuments({ user: req.user._id, read: false }),
    ]);
    res.status(200).json({ notifications, unreadCount });
  } catch (error) {
    console.error('Notifications fetch failed:', error);
    res.status(500).json({ message: 'Error fetching notifications' });
  }
};

const markNotificationRead = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid notification id' });
    }
    const notification = await Notification.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(req.params.id), user: req.user._id },
      { $set: { read: true } },
      { new: true }
    );
    if (!notification) return res.status(404).json({ message: 'Notification not found' });
    return res.status(200).json({ notification });
  } catch (error) {
    console.error('Notification read failed:', error);
    return res.status(500).json({ message: 'Error updating notification' });
  }
};

const markAllNotificationsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, read: false },
      { $set: { read: true } }
    );
    res.status(200).json({ message: 'All notifications marked as read' });
  } catch (error) {
    console.error('Notifications read-all failed:', error);
    res.status(500).json({ message: 'Error updating notifications' });
  }
};

module.exports = {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
