const mongoose = require('mongoose');
const Product = require('../models/Product');
const User = require('../models/User');

// Saved listings live on the user document, so save/unsave are single
// atomic array updates: $addToSet and $pull make both idempotent, and
// repeating a request (double tap, retry) can never duplicate or error.
const parseProductId = (req, res) => {
  if (!mongoose.isValidObjectId(req.params.productId)) {
    res.status(400).json({ message: 'Invalid product id' });
    return null;
  }
  return new mongoose.Types.ObjectId(req.params.productId);
};

const saveProduct = async (req, res) => {
  try {
    const productId = parseProductId(req, res);
    if (!productId) return;

    const product = await Product.findById(productId).select('_id');
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    await User.updateOne({ _id: req.user._id }, { $addToSet: { savedProducts: productId } });
    return res.status(200).json({ saved: true });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Error saving product' });
  }
};

const unsaveProduct = async (req, res) => {
  try {
    const productId = parseProductId(req, res);
    if (!productId) return;

    // No existence check: unsaving a listing that was deleted after it
    // was saved must still clear the dangling id.
    await User.updateOne({ _id: req.user._id }, { $pull: { savedProducts: productId } });
    return res.status(200).json({ saved: false });
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Error removing saved product' });
  }
};

const getSavedProducts = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('savedProducts')
      .populate({ path: 'savedProducts', populate: { path: 'seller', select: 'name' } });

    // Populate turns deleted listings into null; drop them and show the
    // most recently saved first.
    const saved = (user?.savedProducts || []).filter(Boolean).reverse();
    return res.status(200).json(saved);
  } catch (error) {
    return res.status(500).json({ message: error.message || 'Error fetching saved products' });
  }
};

module.exports = {
  saveProduct,
  unsaveProduct,
  getSavedProducts,
};
