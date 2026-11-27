const { seedE2eData } = require('../../backend/tests/e2eFixtures.cjs');

module.exports = async () => {
  await seedE2eData();
};
