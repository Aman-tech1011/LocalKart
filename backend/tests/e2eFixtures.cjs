const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const Product = require('../models/Product');
const User = require('../models/User');

const TEST_EMAIL = 'e2e-seller@localkart.invalid';
const TEST_PASSWORD = 'TestPass123@';
const TEST_CAMPUS = 'LocalKart E2E Campus';
const TEST_DATABASE_URI = 'mongodb://127.0.0.1:27017/localkart_e2e';

async function withTestDatabase(work) {
  await mongoose.connect(TEST_DATABASE_URI);
  try {
    await work();
  } finally {
    await mongoose.disconnect();
  }
}

async function removeExistingSellerData() {
  const previousUser = await User.findOne({ email: TEST_EMAIL });
  if (!previousUser) return;

  await Promise.all([
    Product.deleteMany({ seller: previousUser._id }),
    Message.deleteMany({ $or: [{ sender: previousUser._id }, { receiver: previousUser._id }] }),
  ]);
  await User.deleteOne({ _id: previousUser._id });
}

async function seedE2eData() {
  await withTestDatabase(async () => {
    await removeExistingSellerData();

    const seller = await User.create({
      name: 'LocalKart E2E Seller',
      email: TEST_EMAIL,
      password: await bcrypt.hash(TEST_PASSWORD, 10),
      college: TEST_CAMPUS,
      authVersion: 0,
    });

    await Product.create({
      title: 'E2E Marketplace Book',
      description: 'A seeded book listing for browser validation.',
      category: 'Books',
      price: 450,
      condition: 'Good',
      images: [],
      status: 'active',
      seller: seller._id,
      college: TEST_CAMPUS,
      location: 'Test Library',
    });
  });
}

async function removeE2eData() {
  await withTestDatabase(async () => {
    await removeExistingSellerData();
  });
}

module.exports = { seedE2eData, removeE2eData };
