// Lenient campus match, same rule as signup (authController): the campus
// key is the first word of CAMPUS_NAME and must appear as a whole word in
// both colleges, so "GLA University" and "GLA" match but "Glasgow" does
// not match "GLA". Signup accepts the long form while listings store the
// short CAMPUS_NAME, so strict equality locked real same-campus users out
// of messaging and purchases.
const sameCampus = (collegeA, collegeB) => {
  const campusKey = (process.env.CAMPUS_NAME?.trim() || String(collegeB || '').trim() || '')
    .split(/\s+/)[0]?.toLowerCase();
  const wordsOf = (value) => String(value || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  return Boolean(campusKey)
    && wordsOf(collegeA).includes(campusKey)
    && wordsOf(collegeB).includes(campusKey);
};

module.exports = { sameCampus };
