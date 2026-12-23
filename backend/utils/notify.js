const Notification = require('../models/Notification');

// Fire-and-forget: a notification failure must never break the action
// that triggered it (sale, message, review). Self-notifications are
// dropped — you do not need a bell for your own actions.
const createNotification = async ({ user, type, title, body, link, product, actor }) => {
  try {
    if (!user || (actor && String(user) === String(actor))) return null;
    return await Notification.create({ user, type, title, body, link, product, actor });
  } catch (error) {
    console.error('Notification create failed:', error.message);
    return null;
  }
};

// Chatty events (messages) collapse into one unread notification per
// conversation instead of stacking a new one per message.
const upsertUnreadNotification = async ({ user, type, title, body, link, product, actor }) => {
  try {
    if (!user || (actor && String(user) === String(actor))) return null;
    const existing = await Notification.findOne({ user, type, product, actor, read: false });
    if (existing) {
      existing.title = title;
      existing.body = body;
      existing.link = link;
      existing.createdAt = new Date();
      await existing.save();
      return existing;
    }
    return await Notification.create({ user, type, title, body, link, product, actor });
  } catch (error) {
    console.error('Notification upsert failed:', error.message);
    return null;
  }
};

module.exports = { createNotification, upsertUnreadNotification };
