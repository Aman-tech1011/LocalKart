const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 10,
    },
    college: {
      type: String,
      default: '',
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    role: {
      type: String,
      enum: ['student', 'seller', 'admin'],
      default: 'student',
    },
    authVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    // Users this user has blocked: neither side can start a new message
    // while a block stands either way. The conversation history stays
    // visible; only new messages are refused.
    blockedUsers: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    // Listings this user saved for later, in save order (oldest first).
    // A deleted listing can linger here as a dangling id; reads filter
    // those out instead of failing.
    savedProducts: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('User', userSchema);
