const { removeE2eData } = require('../../backend/tests/e2eFixtures.cjs');

module.exports = async () => {
  await removeE2eData();
};
