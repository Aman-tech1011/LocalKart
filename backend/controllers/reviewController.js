const mongoose = require('mongoose');
const Review = require('../models/Review');
const Product = require('../models/Product');
const { createNotification } = require('../utils/notify');

const createReview = async (req, res) => {
  try {
    const { reviewedUser, product, rating, comment } = req.body;

    if (!reviewedUser || !product || !rating) {
      return res.status(400).json({ message: 'Reviewed user, product and rating are required' });
    }

    const ratingValue = Number(rating);
    if (!Number.isFinite(ratingValue) || ratingValue < 1 || ratingValue > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5' });
    }

    if (!mongoose.isValidObjectId(product) || !mongoose.isValidObjectId(reviewedUser)) {
      return res.status(400).json({ message: 'Invalid product or user id' });
    }

    const productExists = await Product.findById(product);

    if (!productExists) {
      return res.status(404).json({ message: 'Product not found' });
    }

    // Only the buyer of a completed sale can review, and only the
    // seller of that sale — otherwise anyone could farm or tank a
    // seller's rating without ever buying anything.
    const isBuyer = productExists.purchasedBy
      && String(productExists.purchasedBy) === String(req.user._id);
    if (productExists.status !== 'sold' || !isBuyer) {
      return res.status(403).json({ message: 'Only the buyer of a completed sale can review this seller' });
    }
    if (String(productExists.seller) !== String(reviewedUser)) {
      return res.status(400).json({ message: 'Reviewed user is not the seller of this product' });
    }

    const existing = await Review.findOne({ reviewer: req.user._id, product: productExists._id });
    if (existing) {
      return res.status(409).json({ message: 'You have already reviewed this purchase' });
    }

    const review = await Review.create({
      reviewer: req.user._id,
      reviewedUser,
      product,
      rating: ratingValue,
      comment,
    });

    await createNotification({
      user: reviewedUser,
      type: 'review_received',
      title: 'New review received',
      body: `${req.user.name} rated you ${ratingValue} star${ratingValue === 1 ? '' : 's'} for "${productExists.title}".`,
      link: `/seller/${reviewedUser}`,
      product: productExists._id,
      actor: req.user._id,
    });

    const reviews = await Review.find({ reviewedUser });
    const averageScore = reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length;

    res.status(201).json({
      message: 'Review added successfully',
      review,
      averageRating: averageScore,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Error creating review' });
  }
};

const getReviewsByUser = async (req, res) => {
  try {
    const reviews = await Review.find({ reviewedUser: req.params.userId })
      .populate('reviewer', 'name')
      .sort({ createdAt: -1 });

    res.status(200).json(reviews);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Error fetching reviews' });
  }
};

module.exports = {
  createReview,
  getReviewsByUser,
};
