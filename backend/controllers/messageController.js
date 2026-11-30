const Message = require('../models/Message');
const Product = require('../models/Product');
const Report = require('../models/Report');
const User = require('../models/User');
const mongoose = require('mongoose');

const sendMessage = async (req, res) => {
  try {
    const { receiver, product, content } = req.body;

    if (!mongoose.isValidObjectId(receiver) || !mongoose.isValidObjectId(product) || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ message: 'Receiver, product and a message are required' });
    }

    if (content.trim().length > 2000) {
      return res.status(400).json({ message: 'Messages must be 2,000 characters or fewer' });
    }

    const listing = await Product.findById(product);
    if (!listing) return res.status(404).json({ message: 'Product not found' });

    const senderId = req.user._id.toString();
    const sellerId = listing.seller.toString();
    if (senderId === receiver) {
      return res.status(400).json({ message: 'You cannot message yourself' });
    }

    const userCampus = req.user.college?.trim().toLowerCase();
    const listingCampus = listing.college?.trim().toLowerCase();
    const sameCampus = !process.env.CAMPUS_NAME ||
      listingCampus === process.env.CAMPUS_NAME.trim().toLowerCase();
    if (!userCampus || !listingCampus || !sameCampus || listingCampus !== userCampus) {
      return res.status(403).json({ message: 'Messaging is limited to your campus marketplace' });
    }

    if (senderId === sellerId) {
      const existingConversation = await Message.exists({
        product,
        $or: [
          { sender: req.user._id, receiver },
          { sender: receiver, receiver: req.user._id },
        ],
      });
      if (!existingConversation) {
        return res.status(403).json({ message: 'Only reply to a student who has contacted you about this listing' });
      }
    } else if (receiver !== sellerId || listing.status !== 'active') {
      return res.status(400).json({ message: 'This listing is not available for new inquiries' });
    }

    // Blocked either way: if the receiver blocked the sender, or the
    // sender blocked the receiver, no new message goes through. The
    // message is deliberately neutral — it never says who blocked whom.
    const blocked = await User.exists({
      $or: [
        { _id: req.user._id, blockedUsers: new mongoose.Types.ObjectId(receiver) },
        { _id: new mongoose.Types.ObjectId(receiver), blockedUsers: req.user._id },
      ],
    });
    if (blocked) {
      return res.status(403).json({ message: "You can't message this user" });
    }

    const messageRecord = await Message.create({
      sender: req.user._id,
      receiver,
      product,
      content: content.trim(),
    });

    const populatedMessage = await messageRecord.populate([
      { path: 'sender', select: 'name' },
      { path: 'receiver', select: 'name' },
      { path: 'product', select: 'title price images status' },
    ]);

    res.status(201).json({ message: 'Message sent successfully', data: populatedMessage });
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ message: 'Invalid product or user id' });
    console.error('Message sending failed:', error);
    res.status(500).json({ message: 'Message sending failed' });
  }
};

const getMessages = async (req, res) => {
  try {
    const filter = {
      $or: [
        { sender: req.user._id },
        { receiver: req.user._id },
      ],
    };
    if (req.query.product && !mongoose.isValidObjectId(req.query.product)) {
      return res.status(400).json({ message: 'Invalid product id' });
    }
    if (req.query.with && !mongoose.isValidObjectId(req.query.with)) {
      return res.status(400).json({ message: 'Invalid conversation participant' });
    }
    if (req.query.product) filter.product = req.query.product;
    if (req.query.with) {
      filter.$and = [{
        $or: [
          { sender: req.user._id, receiver: req.query.with },
          { sender: req.query.with, receiver: req.user._id },
        ],
      }];
    }

    const messages = await Message.find(filter)
      .populate('sender', 'name')
      .populate('receiver', 'name')
      .populate('product', 'title price images status seller')
      .sort({ createdAt: 1 });

    res.status(200).json(messages);
  } catch (error) {
    res.status(error.name === 'CastError' ? 400 : 500).json({
      message: error.name === 'CastError' ? 'Invalid product id' : 'Error fetching messages',
    });
  }
};

// A prior conversation between the two users, either way — blocking
// and reporting are for people you have actually messaged with, not
// for strangers picked out of nowhere.
const hasConversation = (userA, userB) => Message.exists({
  $or: [
    { sender: userA, receiver: userB },
    { sender: userB, receiver: userA },
  ],
});

const blockUser = async (req, res) => {
  try {
    const { userId } = req.body;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'A valid user id is required' });
    }
    if (userId === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot block yourself' });
    }
    const otherId = new mongoose.Types.ObjectId(userId);
    if (!(await hasConversation(req.user._id, otherId))) {
      return res.status(403).json({ message: 'You can only block someone you have messaged with' });
    }
    // $addToSet makes blocking idempotent: blocking twice is still one block.
    await User.updateOne({ _id: req.user._id }, { $addToSet: { blockedUsers: otherId } });
    return res.status(200).json({ blocked: true, userId });
  } catch (error) {
    console.error('Blocking user failed:', error);
    return res.status(500).json({ message: 'Could not block this user' });
  }
};

const unblockUser = async (req, res) => {
  try {
    const { userId } = req.body;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: 'A valid user id is required' });
    }
    await User.updateOne({ _id: req.user._id }, { $pull: { blockedUsers: new mongoose.Types.ObjectId(userId) } });
    return res.status(200).json({ blocked: false, userId });
  } catch (error) {
    console.error('Unblocking user failed:', error);
    return res.status(500).json({ message: 'Could not unblock this user' });
  }
};

const getBlockedUsers = async (req, res) => {
  try {
    // Scoped by construction: only the logged-in user's own block list.
    const me = await User.findById(req.user._id).select('blockedUsers');
    return res.status(200).json({ blocked: (me?.blockedUsers || []).map((id) => id.toString()) });
  } catch (error) {
    console.error('Blocked list failed:', error);
    return res.status(500).json({ message: 'Could not load blocked users' });
  }
};

const REPORT_REASONS = ['spam', 'abusive', 'scam', 'other'];

const reportUser = async (req, res) => {
  try {
    const { userId, reason, messageId, product } = req.body;
    if (!mongoose.isValidObjectId(userId) || !REPORT_REASONS.includes(reason)) {
      return res.status(400).json({ message: 'A valid user id and reason are required' });
    }
    if (userId === req.user._id.toString()) {
      return res.status(400).json({ message: 'You cannot report yourself' });
    }
    const otherId = new mongoose.Types.ObjectId(userId);
    if (!(await hasConversation(req.user._id, otherId))) {
      return res.status(403).json({ message: 'You can only report someone you have messaged with' });
    }
    let messageObjectId;
    if (messageId !== undefined) {
      if (!mongoose.isValidObjectId(messageId)) {
        return res.status(400).json({ message: 'Invalid message id' });
      }
      messageObjectId = new mongoose.Types.ObjectId(messageId);
      // The cited message must belong to this reporter's own conversation —
      // a random message id from someone else's chat cannot be attached.
      const cited = await Message.exists({
        _id: messageObjectId,
        $or: [{ sender: req.user._id }, { receiver: req.user._id }],
      });
      if (!cited) return res.status(400).json({ message: 'Invalid message id' });
    }
    let productObjectId;
    if (product !== undefined) {
      if (!mongoose.isValidObjectId(product)) {
        return res.status(400).json({ message: 'Invalid product id' });
      }
      productObjectId = new mongoose.Types.ObjectId(product);
    }
    const report = await Report.create({
      reporter: req.user._id,
      reportedUser: otherId,
      reason,
      messageId: messageObjectId,
      product: productObjectId,
    });
    return res.status(201).json({ message: 'Report received', report: report._id });
  } catch (error) {
    console.error('Reporting user failed:', error);
    return res.status(500).json({ message: 'Could not send this report' });
  }
};

module.exports = {
  sendMessage,
  getMessages,
  blockUser,
  unblockUser,
  getBlockedUsers,
  reportUser,
};
