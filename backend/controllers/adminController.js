const mongoose = require('mongoose');
const User = require('../models/User');
const Product = require('../models/Product');
const Report = require('../models/Report');

// Admin-only. The role is set directly in the database; signup can
// never create an admin (register hardcodes role 'student').
const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required.' });
  }
  return next();
};

const getStats = async (req, res, next) => {
  try {
    const [users, listings, activeListings, soldListings, openReports] = await Promise.all([
      User.countDocuments(),
      Product.countDocuments({ isDemo: { $ne: true } }),
      Product.countDocuments({ isDemo: { $ne: true }, status: 'active' }),
      Product.countDocuments({ isDemo: { $ne: true }, status: 'sold' }),
      Report.countDocuments({ status: 'open' }),
    ]);
    res.status(200).json({ users, listings, activeListings, soldListings, openReports });
  } catch (error) {
    next(error);
  }
};

const getReports = async (req, res, next) => {
  try {
    const status = req.query.status === 'resolved' ? 'resolved' : 'open';
    const reports = await Report.find({ status })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('reporter', 'name email college')
      .populate('reportedUser', 'name email college')
      .populate('product', 'title price status')
      .lean();
    res.status(200).json({ reports });
  } catch (error) {
    next(error);
  }
};

const resolveReport = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid report id.' });
    }
    const report = await Report.findByIdAndUpdate(
      new mongoose.Types.ObjectId(req.params.id),
      { status: 'resolved' },
      { new: true }
    );
    if (!report) {
      return res.status(404).json({ message: 'Report not found.' });
    }
    res.status(200).json({ message: 'Report resolved.', report });
  } catch (error) {
    next(error);
  }
};

const removeListing = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid listing id.' });
    }
    const product = await Product.findByIdAndDelete(new mongoose.Types.ObjectId(req.params.id));
    if (!product) {
      return res.status(404).json({ message: 'Listing not found.' });
    }
    res.status(200).json({ message: 'Listing removed.' });
  } catch (error) {
    next(error);
  }
};

module.exports = { requireAdmin, getStats, getReports, resolveReport, removeListing };
