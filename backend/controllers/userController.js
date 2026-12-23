const mongoose = require('mongoose');
const Product = require('../models/Product');
const Review = require('../models/Review');
const User = require('../models/User');

// Public seller profile: who they are, what they are selling now, and
// what past buyers said. Never exposes email or phone.
const getSellerProfile = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }
    const userId = new mongoose.Types.ObjectId(req.params.id);

    const user = await User.findById(userId).select('name college createdAt');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const [listings, reviews] = await Promise.all([
      Product.find({ seller: userId, status: 'active' })
        .populate('seller', 'name college')
        .sort({ createdAt: -1, _id: -1 })
        .limit(50),
      Review.find({ reviewedUser: userId })
        .populate('reviewer', 'name')
        .populate('product', 'title')
        .sort({ createdAt: -1 })
        .limit(50),
    ]);

    const reviewCount = reviews.length;
    const averageRating = reviewCount
      ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviewCount) * 10) / 10
      : null;

    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        college: user.college,
        memberSince: user.createdAt,
      },
      listings,
      reviews,
      averageRating,
      reviewCount,
    });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Error fetching seller profile' });
  }
};

module.exports = {
  getSellerProfile,
};
