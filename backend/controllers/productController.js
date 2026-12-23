const fs = require('fs/promises');
const Product = require('../models/Product');
const Message = require('../models/Message');
const User = require('../models/User');
const { cloudinary, hasCloudinaryConfig } = require('../config/cloudinary');
const { sameCampus } = require('../utils/campus');
const { createNotification } = require('../utils/notify');
const {
  getCachedListings, setCachedListings, invalidateListingsCache, isRedisConfigured,
} = require('../utils/redis');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const demoTitlePattern = /^LocalKart Demo \d+:/i;
const isDemoProduct = (product) => product.isDemo === true || demoTitlePattern.test(product.title);
const removeLocalUploads = async (files) => {
  await Promise.all((files || []).map(async (file) => {
    try {
      await fs.unlink(file.path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }));
};

const getReplacedDemoIds = async (campusName) => {
  const campusFilter = campusName
    ? { college: new RegExp(`^${escapeRegex(campusName)}$`, 'i') }
    : {};
  const [realCounts, demoProducts] = await Promise.all([
    Product.aggregate([
      {
        $match: {
          ...campusFilter,
          status: 'active',
          isDemo: { $ne: true },
          title: { $not: demoTitlePattern },
        },
      },
      {
        $group: {
          _id: {
            college: { $toLower: '$college' },
            category: '$category',
          },
          count: { $sum: 1 },
        },
      },
    ]),
    Product.find({
      ...campusFilter,
      status: 'active',
      $or: [{ isDemo: true }, { title: demoTitlePattern }],
    }).sort({ college: 1, category: 1, createdAt: 1, _id: 1 }).select('_id college category'),
  ]);

  const remainingByCampusCategory = new Map();

  for (const { _id, count } of realCounts) {
    const categoryKey = JSON.stringify([String(_id.college || '').toLowerCase(), _id.category]);
    remainingByCampusCategory.set(categoryKey, count);
  }

  const replacedIds = new Set();
  for (const product of demoProducts) {
    const categoryKey = JSON.stringify([String(product.college || '').toLowerCase(), product.category]);
    const categoryRemaining = remainingByCampusCategory.get(categoryKey) || 0;
    if (!categoryRemaining) continue;

    replacedIds.add(product._id.toString());
    remainingByCampusCategory.set(categoryKey, categoryRemaining - 1);
  }

  return demoProducts
    .filter((product) => replacedIds.has(product._id.toString()))
    .map((product) => product._id);
};

const createProduct = async (req, res) => {
  try {
    const { title, description, category, price, condition, location } = req.body;
    const cleanTitle = typeof title === 'string' ? title.trim() : '';
    const cleanDescription = typeof description === 'string' ? description.trim() : '';
    const cleanCategory = typeof category === 'string' ? category.trim() : '';
    const priceValue = Number(price);

    if (
      !cleanTitle
      || cleanTitle.length > 120
      || !cleanDescription
      || cleanDescription.length > 3000
      || !cleanCategory
      || price === undefined
      || price === null
      || price === ''
      || !Number.isFinite(priceValue)
      || priceValue < 0
      || (location !== undefined && typeof location !== 'string')
      || (typeof location === 'string' && location.trim().length > 160)
    ) {
      await removeLocalUploads(req.files);
      return res.status(400).json({ message: 'Please provide a title, description, category and valid price' });
    }

    const imageUrls = (req.files || []).map((file) => `/uploads/${encodeURIComponent(file.filename)}`);
    if (hasCloudinaryConfig && req.files?.length) {
      for (const [index, file] of req.files.entries()) {
        try {
          const result = await cloudinary.uploader.upload(file.path, { folder: 'localkart/products' });
          imageUrls[index] = result.secure_url;
        } catch (error) {
          console.error('Cloudinary upload failed; retaining the local image:', error.message);
        }
      }
    }

    const product = await Product.create({
      title: cleanTitle,
      description: cleanDescription,
      category: cleanCategory,
      price: priceValue,
      condition: condition || 'Good',
      location: typeof location === 'string' ? location.trim() : '',
      images: imageUrls,
      seller: req.user._id,
      college: process.env.CAMPUS_NAME?.trim() || req.user.college,
    });

    await invalidateListingsCache();

    res.status(201).json({
      message: 'Product created successfully',
      product: await product.populate('seller', 'name college'),
    });
  } catch (error) {
    console.error('Product creation failed:', error);
    try {
      await removeLocalUploads(req.files);
    } catch (cleanupError) {
      console.error('Uploaded image cleanup failed:', cleanupError);
    }
    res.status(error.name === 'ValidationError' ? 400 : 500).json({
      message: error.name === 'ValidationError' ? 'Please check the listing details' : 'Product creation failed',
    });
  }
};

// Offset pagination params: `limit` (default 50, max 100) + `offset`
// (default 0) — same limits as message pagination — plus `sort`
// (newest | price_asc | price_desc, default newest). Returns
// { limit, offset, sort } or { error } for a 400. Kept out of
// getProducts so that function stays under Sonar's complexity limit.
// _id breaks ties in every order so pages are stable.
const PRODUCT_SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: -1 },
};

const parseProductPage = (query) => {
  let limit = 50;
  if (query.limit !== undefined) {
    limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return { error: 'Limit must be between 1 and 100' };
    }
  }
  let offset = 0;
  if (query.offset !== undefined) {
    offset = Number(query.offset);
    if (!Number.isInteger(offset) || offset < 0) {
      return { error: 'Offset must be a non-negative integer' };
    }
  }
  const sort = query.sort === undefined ? 'newest' : query.sort;
  if (!Object.hasOwn(PRODUCT_SORTS, sort)) {
    return { error: 'Sort must be one of newest, price_asc, price_desc' };
  }
  return { limit, offset, sort };
};

const getProducts = async (req, res) => {
  try {
    const { category, minPrice, maxPrice, search, status } = req.query;
    const { limit, offset, sort, error } = parseProductPage(req.query);
    if (error) return res.status(400).json({ message: error });
    const filter = { status: status === 'sold' ? 'sold' : 'active' };
    const requestedCampus = typeof req.query.college === 'string' ? req.query.college.trim() : '';
    const campusName = process.env.CAMPUS_NAME?.trim() || requestedCampus;

    if (campusName) filter.college = new RegExp(`^${escapeRegex(campusName)}$`, 'i');

    if (typeof category === 'string' && category !== 'All') {
      filter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
    }

    if (minPrice || maxPrice) {
      filter.price = {};
      if (minPrice && Number.isFinite(Number(minPrice))) filter.price.$gte = Number(minPrice);
      if (maxPrice && Number.isFinite(Number(maxPrice))) filter.price.$lte = Number(maxPrice);
    }

    if (typeof search === 'string' && search.trim()) {
      const term = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [{ title: term }, { description: term }, { category: term }];
    }

    // Normalized limit/offset always join the cache key, so each page
    // caches separately and pre-pagination cache entries (plain arrays,
    // no page in the key) can never be served for a paged request.
    const cacheQuery = {
      category, minPrice, maxPrice, search, status: filter.status, college: campusName,
      limit: String(limit), offset: String(offset), sort,
    };
    const cached = await getCachedListings(cacheQuery);
    if (cached.hit) {
      res.set('X-Cache', 'HIT');
      res.set('X-Has-More', cached.value.hasMore ? 'true' : 'false');
      return res.status(200).json(cached.value.items);
    }

    const replacedDemoIds = await getReplacedDemoIds(campusName);
    if (replacedDemoIds.length) filter._id = { $nin: replacedDemoIds };

    // One extra row probes whether another page exists, so no count
    // query is needed.
    const rows = await Product.find(filter)
      .populate('seller', 'name college')
      .sort(PRODUCT_SORTS[sort])
      .skip(offset)
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const products = hasMore ? rows.slice(0, limit) : rows;

    // The header is set before sending so the hit rate is measurable
    // from access logs; the cache write runs after the response is out.
    res.set('X-Cache', isRedisConfigured() ? 'MISS' : 'BYPASS');
    res.set('X-Has-More', hasMore ? 'true' : 'false');
    res.status(200).json(products);
    await setCachedListings(cacheQuery, { items: products, hasMore });
  } catch (error) {
    console.error('Product fetch failed:', error);
    res.status(500).json({ message: 'Error fetching products' });
  }
};

const getProductById = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).populate('seller', 'name college');
    const requestedCampus = typeof req.query.college === 'string' ? req.query.college.trim() : '';
    const campusName = process.env.CAMPUS_NAME?.trim() || requestedCampus;

    if (!product || (campusName && (!product.college || product.college.toLowerCase() !== campusName.toLowerCase()))) {
      return res.status(404).json({ message: 'Product not found' });
    }

    if (isDemoProduct(product)) {
      const replacedDemoIds = await getReplacedDemoIds(product.college);
      if (replacedDemoIds.some((id) => id.equals(product._id))) {
        return res.status(404).json({ message: 'Product not found' });
      }
    }

    res.status(200).json(product);
  } catch (error) {
    res.status(error.name === 'CastError' ? 400 : 500).json({
      message: error.name === 'CastError' ? 'Invalid product id' : 'Error fetching product',
    });
  }
};

const updateProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);

    if (!product) return res.status(404).json({ message: 'Product not found' });
    if (product.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this product' });
    }

    const editableFields = ['title', 'description', 'category', 'price', 'condition', 'location', 'status'];
    const updates = Object.fromEntries(
      editableFields
        .filter((field) => req.body[field] !== undefined)
        .map((field) => [field, req.body[field]])
    );
    // A buyer has already agreed to the listed details; changing them
    // mid-sale would be a bait-and-switch. Status changes (confirming
    // or relisting) stay allowed.
    const editsDetails = ['title', 'description', 'category', 'price', 'condition', 'location']
      .some((field) => updates[field] !== undefined && String(updates[field]) !== String(product[field]));
    if (product.purchaseRequestedBy && editsDetails) {
      return res.status(409).json({
        message: 'A buyer has requested this item. Confirm or relist it before editing the details.',
      });
    }
    if (updates.status === 'active') {
      updates.purchasedBy = null;
      updates.purchaseRequestedBy = null;
      updates.purchaseRequestedAt = null;
    }
    const updatedProduct = await Product.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    }).populate('seller', 'name college');

    await invalidateListingsCache();

    // Price drop: everyone who saved this listing hears about it.
    // Only a real decrease on a still-active listing counts.
    const newPrice = Number(updates.price);
    if (updates.price !== undefined && Number.isFinite(newPrice)
      && newPrice < product.price && updatedProduct.status === 'active') {
      const savers = await User.find({ savedProducts: product._id }).select('_id');
      await Promise.all(savers.map((saver) => createNotification({
        user: saver._id,
        type: 'price_drop',
        title: 'Price dropped on a saved item',
        body: `"${updatedProduct.title}" is now ₹${newPrice.toLocaleString('en-IN')} (was ₹${product.price.toLocaleString('en-IN')}).`,
        link: `/product/${product._id}`,
        product: product._id,
        actor: req.user._id,
      })));
    }

    res.status(200).json({ message: 'Product updated successfully', product: updatedProduct });
  } catch (error) {
    const clientError = ['ValidationError', 'CastError'].includes(error.name);
    res.status(clientError ? 400 : 500).json({
      message: clientError ? 'Please check the update details' : 'Error updating product',
    });
  }
};

const requestPurchase = async (req, res) => {
  try {
    const listing = await Product.findById(req.params.id);
    if (!listing) return res.status(404).json({ message: 'Product not found' });

    const buyerId = req.user._id.toString();
    const sellerId = listing.seller.toString();
    if (buyerId === sellerId) {
      return res.status(403).json({ message: 'You cannot buy your own listing' });
    }

    if (!sameCampus(req.user.college, listing.college)) {
      return res.status(403).json({ message: 'Purchases are limited to your campus marketplace' });
    }

    const conversationExists = await Message.exists({
      product: listing._id,
      $or: [
        { sender: req.user._id, receiver: listing.seller },
        { sender: listing.seller, receiver: req.user._id },
      ],
    });
    if (!conversationExists) {
      return res.status(403).json({ message: 'Message the seller before confirming this purchase' });
    }

    const requestedListing = await Product.findOneAndUpdate(
      { _id: listing._id, status: 'active', purchaseRequestedBy: null },
      { $set: { purchaseRequestedBy: req.user._id, purchaseRequestedAt: new Date() } },
      { new: true }
    );
    if (!requestedListing) return res.status(409).json({ message: 'A purchase request is already pending or this item is no longer available' });

    await invalidateListingsCache();

    try {
      await Message.create({
        sender: req.user._id,
        receiver: listing.seller,
        product: listing._id,
        content: 'I have bought this item. Please review and confirm the sale from your listings.',
      });
    } catch (error) {
      await Product.updateOne(
        { _id: requestedListing._id, status: 'active', purchaseRequestedBy: req.user._id },
        { $unset: { purchaseRequestedBy: 1, purchaseRequestedAt: 1 } }
      );
      throw error;
    }

    await createNotification({
      user: listing.seller,
      type: 'purchase_request',
      title: 'Purchase request received',
      body: `${req.user.name} says they bought "${listing.title}". Confirm the sale from your dashboard.`,
      link: '/dashboard',
      product: listing._id,
      actor: req.user._id,
    });

    res.status(200).json({
      message: 'Purchase request sent. The listing will remain available until the seller confirms the sale.',
      product: requestedListing,
    });
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ message: 'Invalid product id' });
    console.error('Purchase request failed:', error);
    res.status(500).json({ message: 'Could not send the purchase request. Please try again.' });
  }
};

const confirmSale = async (req, res) => {
  try {
    const listing = await Product.findById(req.params.id);
    if (!listing) return res.status(404).json({ message: 'Product not found' });
    if (listing.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Only the seller can confirm this sale' });
    }
    if (listing.status !== 'active' || !listing.purchaseRequestedBy) {
      return res.status(409).json({ message: 'There is no pending purchase request for this listing' });
    }

    const buyerId = listing.purchaseRequestedBy;
    const soldListing = await Product.findOneAndUpdate(
      { _id: listing._id, status: 'active', purchaseRequestedBy: buyerId },
      {
        $set: { status: 'sold', purchasedBy: buyerId },
        $unset: { purchaseRequestedBy: 1, purchaseRequestedAt: 1 },
      },
      { new: true }
    );
    if (!soldListing) return res.status(409).json({ message: 'The pending purchase request has changed. Refresh your listings.' });

    await invalidateListingsCache();

    try {
      await Message.create({
        sender: req.user._id,
        receiver: buyerId,
        product: listing._id,
        content: 'The seller confirmed the sale. This item is now marked as sold.',
      });
    } catch (error) {
      await Product.updateOne(
        { _id: soldListing._id, status: 'sold', purchasedBy: buyerId },
        {
          $set: { status: 'active', purchaseRequestedBy: buyerId },
          $unset: { purchasedBy: 1 },
        }
      );
      throw error;
    }

    await createNotification({
      user: buyerId,
      type: 'sale_confirmed',
      title: 'Sale confirmed',
      body: `"${listing.title}" is yours. You can review the seller from the listing page.`,
      link: `/product/${listing._id}`,
      product: listing._id,
      actor: req.user._id,
    });

    res.status(200).json({ message: 'Sale confirmed. The listing is now sold.', product: soldListing });
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ message: 'Invalid product id' });
    console.error('Sale confirmation failed:', error);
    res.status(500).json({ message: 'Could not confirm this sale. Please try again.' });
  }
};

const deleteProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);

    if (!product) return res.status(404).json({ message: 'Product not found' });
    if (product.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this product' });
    }

    await product.deleteOne();
    await invalidateListingsCache();
    res.status(200).json({ message: 'Product deleted successfully' });
  } catch (error) {
    res.status(error.name === 'CastError' ? 400 : 500).json({
      message: error.name === 'CastError' ? 'Invalid product id' : 'Error deleting product',
    });
  }
};

const getMyProducts = async (req, res) => {
  try {
    const products = await Product.find({ seller: req.user._id })
      .populate('seller', 'name college')
      .populate('purchaseRequestedBy', 'name')
      .sort({ createdAt: -1 });
    res.status(200).json(products);
  } catch (error) {
    console.error('Seller listings fetch failed:', error);
    res.status(500).json({ message: 'Error fetching your products' });
  }
};

// Everything the signed-in user has bought or asked to buy, newest
// activity first. Each item carries a plain state for the UI:
// 'purchased' once the seller confirmed, 'requested' while waiting.
const getMyPurchases = async (req, res) => {
  try {
    const products = await Product.find({
      $or: [{ purchasedBy: req.user._id }, { purchaseRequestedBy: req.user._id }],
    })
      .populate('seller', 'name college')
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();

    const purchases = products.map((product) => ({
      ...product,
      purchaseState: String(product.purchasedBy || '') === String(req.user._id)
        ? 'purchased'
        : 'requested',
    }));

    res.status(200).json(purchases);
  } catch (error) {
    console.error('Purchase history fetch failed:', error);
    res.status(500).json({ message: 'Error fetching your purchases' });
  }
};

// Recommendations v1: active listings in the same category, same
// campus first, closest price first, real listings before demo ones.
const getSimilarProducts = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id).select('category price college');
    if (!product) return res.status(404).json({ message: 'Product not found' });

    const candidates = await Product.find({
      _id: { $ne: product._id },
      category: product.category,
      status: 'active',
    })
      .populate('seller', 'name college')
      .sort({ createdAt: -1 })
      .limit(50);

    const sameCampusFirst = (item) => (
      product.college && item.college
      && item.college.toLowerCase() === product.college.toLowerCase() ? 0 : 1
    );
    const similar = candidates
      .sort((a, b) => (
        sameCampusFirst(a) - sameCampusFirst(b)
        || Number(isDemoProduct(a)) - Number(isDemoProduct(b))
        || Math.abs(a.price - product.price) - Math.abs(b.price - product.price)
      ))
      .slice(0, 8);

    return res.status(200).json(similar);
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ message: 'Invalid product id' });
    console.error('Similar products fetch failed:', error);
    return res.status(500).json({ message: 'Error fetching similar listings' });
  }
};

module.exports = {
  createProduct,
  getProducts,
  getProductById,
  getSimilarProducts,
  updateProduct,
  requestPurchase,
  confirmSale,
  deleteProduct,
  getMyProducts,
  getMyPurchases,
};
