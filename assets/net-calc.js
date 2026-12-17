/* Seller net proceeds math (2026-12-17). Plain functions, no page code, so the same file
   runs on the page and in tests. Rates: Florida deed tax s. 201.02; title premium
   69O-186.003 F.A.C.; tax proration and early-payment discount s. 197.162; recording
   s. 28.24(13). Title company fees are typical figures by county, not quotes. */
(function (root) {
  var FEES = { // settlement, title search, municipal lien search, courier/wire
    Orange: [450, 150, 150, 95],
    Seminole: [750, 250, 150, 45],
    Osceola: [750, 250, 150, 45],
    Lake: [750, 250, 150, 45],
    Volusia: [750, 250, 150, 45]
  };
  function r2(n) { return Math.round(n * 100) / 100; }
  function num(n) { return typeof n === 'number' && isFinite(n) && n > 0 ? n : 0; }
  function deedTax(price) { return r2(Math.ceil(num(price) / 100) * 0.7); }
  function titlePremium(price) {
    var left = num(price), floor = 0, sum = 0;
    [[1e5, 5.75], [1e6, 5], [5e6, 2.5], [1e7, 2.25], [Infinity, 2]].forEach(function (t) {
      var band = Math.max(0, Math.min(left, t[0] - floor));
      sum += band / 1000 * t[1]; left -= band; floor = t[0];
    });
    return Math.max(r2(sum), 100);
  }
  function validDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return false;
    var d = new Date(iso + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === iso;
  }
  function daysIn(y) { return (Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5; }
  function billYear(today) { var y = +today.slice(0, 4); return +today.slice(5, 7) >= 11 ? y : y - 1; }

  /* Returns {proration, prior, priorNote}. proration > 0: seller credits buyer. < 0: buyer credits seller. */
  function taxes(closing, annual, lastYear, paid) {
    var out = { proration: 0, prior: 0, note: '' };
    if (!validDate(closing)) { out.note = 'date'; return out; }
    annual = num(annual);
    if (!annual) { out.note = 'tax'; return out; }
    var y = +closing.slice(0, 4), m = +closing.slice(5, 7), total = daysIn(y);
    var before = (Date.parse(closing + 'T00:00:00Z') - Date.UTC(y, 0, 1)) / 864e5; // Jan 1 to day before closing
    var daily = r2(annual * 0.96) / total;
    if (lastYear === y && paid === 'yes') out.proration = -r2(daily * (total - before));
    else out.proration = r2(daily * before);
    if (y === lastYear + 1 && paid !== 'yes') {
      if (paid === 'unknown') out.note = 'prior-unknown';
      else if (m >= 4) out.note = 'prior-late';
      else out.prior = r2(annual * (1 - [0.02, 0.01, 0][m - 1]));
    }
    return out;
  }

  function netSheet(i) {
    var price = num(i.price), f = FEES[i.county] || FEES.Orange, loan = num(i.loan);
    var t = taxes(i.closing, i.tax, i.lastBillYear, i.billPaid);
    var premium = titlePremium(price);
    var title = i.titlePaidBy === 'buyer' ? 0 : i.titlePaidBy === 'split' ? premium / 2 : premium;
    var costs = {
      commission: r2(price * num(i.commissionPct) / 100),
      deedTax: deedTax(price),
      title: title,
      closingFees: f[0] + f[1] + f[2] + f[3] + (loan ? 10 : 0),
      estoppel: num(i.estoppel),
      ready: num(i.ready),
      holding: num(i.holding)
    };
    var other = { loan: loan, taxProration: t.proration, priorTax: t.prior, dues: num(i.dues), credits: num(i.credits) };
    function sum(o) { return r2(Object.keys(o).reduce(function (a, k) { return a + o[k]; }, 0)); }
    var a = sum(costs), b = sum(other);
    return { price: price, costs: costs, other: other, totalCosts: a, totalOther: b, net: r2(price - a - b), taxNote: t.note };
  }
  /* Amendment 3 (HJR 1F, 2026; Art. VII s. 6): the homestead exemption for non-school taxes
     rises to $150,000 for 2027 and $250,000 for 2028. A closing in a year whose bill isn't
     out yet is prorated from the last bill, so the split can change. We flag it and don't
     guess: the new year's tax rates aren't set until fall. Returns a note code or ''. */
  function homesteadNote(closing, lastYear, homestead, inherited) {
    if (!validDate(closing) || homestead === 'no') return '';
    var y = +closing.slice(0, 4);
    if (y <= lastYear) return '';
    if (inherited) return 'inherited';
    if (y !== 2027 && y !== 2028) return '';
    return homestead === 'yes' ? 'lower' : 'maybe';
  }
  var api = { homesteadNote: homesteadNote, netSheet: netSheet, billYear: billYear, validDate: validDate, FEES: FEES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.clNet = api;
})(typeof window === 'undefined' ? globalThis : window);
