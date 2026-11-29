'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');

// These fixtures mirror the fields saved on order line items by routes/orders.js.
// They are deliberately in memory; tests must not depend on data/db.json.
function savedOrder(items, coupon) {
  const totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 42,
    date: '29/11/2026',
    customer: 'Test customer',
    paymentMode: 'cash',
    status: 'completed',
    items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('invoice uses the billed HSN GST rate', function () {
  const order = savedOrder([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 100, qty: 2 }
  ]);
  const billed = pricing.computeTotals(order.items, order.coupon);
  const printed = invoice.computeInvoiceFigures(order);

  assert.equal(billed.tax, 10);
  assert.equal(billed.total, 210);
  assert.equal(printed.tax, billed.tax);
  assert.equal(printed.total, billed.total);
  assert.equal(printed.rows[0].gstPercent, 5);
});

test('invoice applies the same apportioned coupon and post-discount GST as billing', function () {
  const order = savedOrder([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 1000, qty: 1 }
  ], 'SAVE10');
  const billed = pricing.computeTotals(order.items, order.coupon);
  const printed = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { discount: billed.discount, tax: billed.tax, total: billed.total },
    { discount: 100, tax: 45, total: 945 }
  );
  assert.deepEqual(
    { discount: printed.discount, tax: printed.tax, total: printed.total },
    { discount: billed.discount, tax: billed.tax, total: billed.total }
  );
});

test('invoice renderer omits the reconciliation warning when figures match the saved billed total', function () {
  const order = savedOrder([
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 100, qty: 2 }
  ]);
  const html = invoice.render(order);

  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
  assert.match(html, /Invoice Total</);
  assert.match(html, /₹210\.00/);
});

test('CURRENT BEHAVIOUR: invoice uses explicit gstRate as a percentage and rounds the displayed line tax', function () {
  const order = {
    id: 43,
    items: [
      { name: 'Explicit rate item', price: 10, qty: 1, gstRate: 5 }
    ],
    coupon: ''
  };
  const printed = invoice.computeInvoiceFigures(order);

  assert.equal(printed.rows[0].gstPercent, 5);
  assert.equal(printed.rows[0].lineTax, 0.5);
  assert.equal(printed.tax, 0.5);
  assert.equal(printed.total, 10.5);
});

test('invoice observes the same coupon minimum-order check as billing', function () {
  const items = [
    { id: 2, sku: 'DAL-1', name: 'Dal', hsn: '0713', price: 100, qty: 1 }
  ];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const printed = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });

  assert.equal(billed.discount, 0);
  assert.equal(printed.discount, billed.discount);
  assert.equal(printed.total, billed.total);
});

test('invoice GST and total match the amounts stored when the order was billed', function () {
  const items = [
    { id: 1, sku: 'RICE-1', name: 'Rice', hsn: '1006', price: 1000, qty: 1 },
    { id: 2, sku: 'TEA-1', name: 'Tea', hsn: '0902', price: 500, qty: 1 }
  ];
  const order = savedOrder(items, 'SAVE10');
  const printed = invoice.computeInvoiceFigures(order);

  assert.equal(printed.subtotal, order.subtotal);
  assert.equal(printed.discount, order.discount);
  assert.equal(printed.tax, order.tax);
  assert.equal(printed.total, order.total);
  assert.deepEqual(
    printed.rows.map(function (row) { return row.gstPercent; }),
    [5, 18]
  );
});
