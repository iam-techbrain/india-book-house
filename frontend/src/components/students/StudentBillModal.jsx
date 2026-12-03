import React, { useState } from 'react';
import { Printer, Receipt, X, Settings2 } from 'lucide-react';
import { APP_NAME } from '../../config/appConfig';

const REPORT_SIZES = [
  { id: 'A4', label: 'A4 Standard Invoice' },
  { id: '80mm', label: '80mm Thermal Receipt' },
  { id: '58mm', label: '58mm Thermal Receipt' }
];

const SHOP_SETTINGS_KEY = 'ibh_bill_shop_settings';
const REPORT_SIZE_KEY = 'ibh_bill_report_size';

function loadShopSettings() {
  const defaultBrand = APP_NAME && APP_NAME !== 'N/A' ? APP_NAME : 'INDIA BOOK CENTRE';
  try {
    const raw = localStorage.getItem(SHOP_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        shopName: parsed.shopName || defaultBrand,
        address: parsed.address || '',
        phone: parsed.phone || '',
        gstNo: parsed.gstNo || ''
      };
    }
  } catch (e) {
    // Fallback cleanly to default shop header
  }
  return {
    shopName: defaultBrand,
    address: '',
    phone: '',
    gstNo: ''
  };
}

function getBillItemStatus(it) {
  if (!it) return 'PENDING';
  const explicit = (it.item_status || '').toString().trim().toUpperCase();
  if (explicit === 'ISSUED' || explicit === 'DECLINED' || explicit === 'PENDING') return explicit;
  const legacy = (it.status || '').toString().trim().toUpperCase();
  if (legacy === 'YES' || legacy === 'ISSUED' || it.purchased === true) return 'ISSUED';
  if (legacy === 'DECLINED') return 'DECLINED';
  return 'PENDING';
}

// Student Tax Invoice & Thermal Receipt Modal showing all bundle books (Paid/Taken, Due, Not Taken)
export default function StudentBillModal({ student, onClose }) {
  const [reportSize, setReportSize] = useState(() => {
    return localStorage.getItem(REPORT_SIZE_KEY) || '80mm';
  });
  const [shopInfo, setShopInfo] = useState(loadShopSettings);
  const [isEditingShop, setIsEditingShop] = useState(false);

  if (!student) return null;

  let allItems = student.items_checklist || student.items || [];
  if (typeof allItems === 'string') {
    try {
      allItems = JSON.parse(allItems);
    } catch (e) {
      allItems = [];
    }
  }
  if (!Array.isArray(allItems)) allItems = [];

  const issuedItems = allItems.filter((it) => getBillItemStatus(it) === 'ISSUED');
  const declinedItems = allItems.filter((it) => getBillItemStatus(it) === 'DECLINED');
  const dueItems = allItems.filter((it) => getBillItemStatus(it) === 'PENDING');
  const duePaidItems = dueItems.filter((it) => Boolean(it.due_paid));
  const dueUnpaidItems = dueItems.filter((it) => !it.due_paid);

  // Include ALL bundle/checklist items in the bill table so Paid/Taken, Due & Not Taken are crystal clear
  const allBookRows = allItems.filter((it) => (it.item_type || 'BOOK').toUpperCase() === 'BOOK');
  const allOtherRows = allItems.filter((it) => (it.item_type || 'BOOK').toUpperCase() !== 'BOOK');

  const calcBilledSubtotal = (list) => list.reduce((sum, it) => {
    const st = getBillItemStatus(it);
    const isBilled = st === 'ISSUED' || (st === 'PENDING' && Boolean(it.due_paid));
    if (!isBilled) return sum;
    const qty = Math.max(1, parseInt(it.qty) || 1);
    const price = parseFloat(it.price) || 0;
    return sum + (parseFloat(it.subtotal) || price * qty);
  }, 0);

  const booksTotalA = calcBilledSubtotal(allBookRows);
  const otherTotalB = calcBilledSubtotal(allOtherRows);
  const grandTotal = booksTotalA + otherTotalB;

  const concession = Math.max(0, parseFloat(student.concession) || 0);
  const netPayable = Math.max(0, grandTotal - concession);
  const paidAmount = Math.max(0, parseFloat(student.paid_amount) || 0);
  const dueAmount = Math.max(0, netPayable - paidAmount);

  let paymentStatus = 'UNPAID';
  if (dueAmount === 0 && netPayable > 0) paymentStatus = 'PAID';
  else if (paidAmount > 0 && dueAmount > 0) paymentStatus = 'PARTIAL';

  const billNo = `INV-${student.school_id || '1'}-${student.student_id || student.id}`;
  const billDate = student.entry_date || new Date().toISOString().split('T')[0];
  const classTitle = student.class_grade || `Class ${student.class_id}`;

  const handleSelectSize = (sizeId) => {
    setReportSize(sizeId);
    localStorage.setItem(REPORT_SIZE_KEY, sizeId);
  };

  const handleSaveShopInfo = (e) => {
    e.preventDefault();
    localStorage.setItem(SHOP_SETTINGS_KEY, JSON.stringify(shopInfo));
    setIsEditingShop(false);
  };

  // Ordered rows: All Group A (Books) followed by Group B (Notebooks / Stationery)
  let slCounter = 0;
  const orderedRows = [
    ...allBookRows.map((it) => ({ ...it, sl: ++slCounter, _status: getBillItemStatus(it), _duePaid: Boolean(it.due_paid) })),
    ...allOtherRows.map((it) => ({ ...it, sl: ++slCounter, _status: getBillItemStatus(it), _duePaid: Boolean(it.due_paid) }))
  ];

  const getTakenLabel = () => (paymentStatus === 'PAID' ? 'PAID' : 'TAKEN');

  const isThermal = reportSize === '80mm' || reportSize === '58mm';

  const handlePrint = () => {
    const esc = (v) => String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const buildA4Html = () => {
      const rowsHtml = orderedRows.length === 0
        ? `<tr><td colspan="7" style="text-align:center;padding:18px;color:#64748b;">No bundle books or items found.</td></tr>`
        : orderedRows.map((row) => {
            if (row.isSubtotalRow) {
              return `
                <tr class="subtotal-row">
                  <td></td>
                  <td style="text-align:center;font-weight:bold;">${esc(row.label)}</td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td style="text-align:right;font-weight:bold;">${row.amount.toFixed(2)}</td>
                </tr>
              `;
            }
            const qty = Math.max(1, parseInt(row.qty) || 1);
            const price = parseFloat(row.price) || 0;
            const isIssued = row._status === 'ISSUED';
            const isDeclined = row._status === 'DECLINED';
            const isDue = row._status === 'PENDING';
            const isDuePaid = isDue && row._duePaid;
            const amount = (isIssued || isDuePaid) ? (parseFloat(row.subtotal) || (price * qty)) : 0;
            const gst = row.gst_rate || row.gst || '';

            const nameHtml = isDeclined
              ? `<span style="text-decoration:line-through;color:#64748b;">${esc(row.name)}</span>`
              : isDue
              ? `<span style="font-weight:700;color:${isDuePaid ? '#065f46' : '#92400e'};">&#9888; ${esc(row.name)}</span>`
              : esc(row.name);

            const statusBadgeHtml = isIssued
              ? `<span style="font-weight:700;color:#15803d;">${esc(getTakenLabel())}</span>`
              : isDeclined
              ? `<span style="text-decoration:line-through;color:#64748b;font-weight:600;">NOT TAKEN</span>`
              : isDuePaid
              ? `<span style="font-weight:800;color:#065f46;background:#d1fae5;border:1px solid #059669;padding:1px 4px;border-radius:3px;">&#9888; DUE &bull; PAID</span>`
              : `<span style="font-weight:800;color:#b45309;background:#fef3c7;border:1px solid #d97706;padding:1px 4px;border-radius:3px;">&#9888; DUE</span>`;

            const priceHtml = isDeclined
              ? `<span style="text-decoration:line-through;color:#64748b;">${price.toFixed(2)}</span>`
              : price.toFixed(2);

            const amountHtml = isIssued
              ? amount.toFixed(2)
              : isDuePaid
              ? `<span style="color:#065f46;font-weight:700;">${amount.toFixed(2)} (PAID)</span>`
              : isDue
              ? `<span style="color:#b45309;font-weight:700;">0.00 (DUE)</span>`
              : `<span style="color:#64748b;">0.00</span>`;

            return `
              <tr style="${isDeclined ? 'background:#f8fafc;' : isDue ? 'background:#fffbeb;' : ''}">
                <td style="text-align:center;">${row.sl}</td>
                <td>${nameHtml}</td>
                <td style="text-align:center;font-size:10px;">${statusBadgeHtml}</td>
                <td style="text-align:right;">${priceHtml}</td>
                <td style="text-align:center;">${qty}</td>
                <td style="text-align:center;">${esc(gst)}</td>
                <td style="text-align:right;">${amountHtml}</td>
              </tr>
            `;
          }).join('');

      return `
        <!DOCTYPE html>
        <html>
          <head>
            <title>${esc(billNo)} - ${esc(student.student_name)}</title>
            <style>
              @page { size: A4 portrait; margin: 12mm; }
              body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 8px; font-size: 12px; }
              .inv-title { text-align: center; font-weight: bold; font-size: 13px; letter-spacing: 0.5px; margin-bottom: 4px; }
              .shop-name { font-size: 18px; font-weight: 800; text-transform: uppercase; margin: 2px 0; }
              .shop-sub { font-size: 11px; font-weight: 600; margin: 2px 0; }
              .shop-meta { display: flex; justify-content: space-between; font-size: 11px; font-weight: 600; margin-top: 4px; }
              .class-row { display: flex; justify-content: space-between; align-items: baseline; margin: 8px 0 6px; }
              .class-big { font-size: 20px; font-weight: 800; }
              .stu-box { font-size: 11px; line-height: 1.45; text-align: right; }
              table { width: 100%; border-collapse: collapse; margin-top: 4px; }
              th, td { border: 1px solid #000; padding: 4px 6px; font-size: 11.5px; }
              th { font-weight: 700; text-align: center; background: #f8fafc; }
              .subtotal-row td { font-weight: 700; background: #f8fafc; }
              .grand-row td { font-weight: 800; font-size: 14px; }
              .summary-note { margin-top: 8px; display: flex; justify-content: space-between; font-size: 11.5px; gap: 12px; }
              .fee-box { border: 1px solid #000; padding: 6px 10px; min-width: 240px; }
              .fee-line { display: flex; justify-content: space-between; padding: 2px 0; }
              .bundle-summary { margin-top: 8px; border: 1px dashed #475569; padding: 6px 8px; font-size: 10.5px; background: #f8fafc; }
              .sign { margin-top: 28px; text-align: right; font-size: 11px; font-weight: bold; }
            </style>
          </head>
          <body>
            <div class="inv-title">TAX INVOICE / BUNDLE RECORD</div>
            <div class="shop-name">${esc(shopInfo.shopName)}</div>
            ${shopInfo.address ? `<div class="shop-sub">${esc(shopInfo.address)}</div>` : ''}
            <div class="shop-meta">
              <span>${shopInfo.phone ? `PHONE NO. ${esc(shopInfo.phone)}` : `BILL NO: ${esc(billNo)}`}</span>
              <span>${shopInfo.gstNo ? `GST: ${esc(shopInfo.gstNo)}` : `DATE: ${esc(billDate)}`}</span>
            </div>

            <div class="class-row">
              <div class="class-big">${esc(classTitle)}</div>
              <div class="stu-box">
                <div><strong>Student:</strong> ${esc(student.student_name)} (${esc(student.student_id)})</div>
                <div><strong>School:</strong> ${esc(student.school_name || '-')} &bull; Sec ${esc(student.section || 'A')}</div>
                ${student.bundle_name ? `<div><strong>Bundle:</strong> ${esc(student.bundle_name)} (${esc(student.bundle_code || '')})</div>` : ''}
                <div><strong>Bill:</strong> ${esc(billNo)} &bull; <strong>Date:</strong> ${esc(billDate)}</div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width:42px;">SL.</th>
                  <th style="text-align:left;">PARTICULARS (ALL BUNDLE BOOKS)</th>
                  <th style="width:92px;">STATUS</th>
                  <th style="width:68px;">Price</th>
                  <th style="width:42px;">QTY</th>
                  <th style="width:46px;">GST</th>
                  <th style="width:86px;">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
                <tr class="grand-row">
                  <td></td>
                  <td style="text-align:center;">Grand Total (Billed Books)</td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td></td>
                  <td style="text-align:right;">${grandTotal.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>

            <div class="summary-note">
              <div>
                ${student.father_name ? `<div><strong>Father:</strong> ${esc(student.father_name)}</div>` : ''}
                ${student.remarks ? `<div><strong>Remarks:</strong> ${esc(student.remarks)}</div>` : ''}
                <div><strong>Payment Status:</strong> ${esc(paymentStatus)}</div>
                <div style="margin-top:4px;">
                  <strong>Bundle Summary:</strong>
                  ${esc(getTakenLabel())}: <strong>${issuedItems.length}</strong> &bull;
                  Due: <strong style="color:#b45309;">${dueItems.length}</strong> &bull;
                  Not Taken: <strong>${declinedItems.length}</strong>
                </div>
              </div>
              <div class="fee-box">
                ${concession > 0 ? `<div class="fee-line"><span>Concession${student.concession_reason ? ` (${esc(student.concession_reason)})` : ''}:</span><span>-${concession.toFixed(2)}</span></div>` : ''}
                <div class="fee-line" style="font-weight:bold;"><span>Net Payable:</span><span>₹${netPayable.toFixed(2)}</span></div>
                <div class="fee-line"><span>Paid Amount:</span><span>₹${paidAmount.toFixed(2)}</span></div>
                <div class="fee-line" style="font-weight:bold;"><span>Due Balance:</span><span>₹${dueAmount.toFixed(2)}</span></div>
              </div>
            </div>

            ${(dueItems.length > 0 || declinedItems.length > 0) ? `
              <div class="bundle-summary">
                ${duePaidItems.length > 0 ? `<div style="color:#065f46;"><strong>&#9888; Due Books (Money PAID — Only Book Delivery Pending):</strong> ${duePaidItems.map((it) => `${esc(it.name)} [DUE • PAID]`).join(', ')}</div>` : ''}
                ${dueUnpaidItems.length > 0 ? `<div style="color:#92400e;margin-top:2px;"><strong>&#9888; Due Books (Unpaid — Collect ₹ &amp; Deliver Next Visit):</strong> ${dueUnpaidItems.map((it) => `${esc(it.name)} [DUE]`).join(', ')}</div>` : ''}
                ${declinedItems.length > 0 ? `<div style="margin-top:2px;"><strong>Not Taken (Skipped):</strong> ${declinedItems.map((it) => `<span style="text-decoration:line-through;color:#475569;">${esc(it.name)}</span>`).join(', ')}</div>` : ''}
              </div>
            ` : ''}

            <div class="sign">Authorized Signatory</div>
          </body>
        </html>
      `;
    };

    const buildThermalHtml = (paperWidth) => {
      const isNarrow = paperWidth === '58mm';
      const rowsHtml = orderedRows.length === 0
        ? `<tr><td colspan="4" style="text-align:center;padding:8px 0;">No bundle items</td></tr>`
        : orderedRows.map((row) => {
            if (row.isSubtotalRow) {
              return `
                <tr style="border-top:1px dashed #000;border-bottom:1px dashed #000;font-weight:bold;">
                  <td></td>
                  <td>${esc(row.label)}</td>
                  <td></td>
                  <td style="text-align:right;">${row.amount.toFixed(2)}</td>
                </tr>
              `;
            }
            const qty = Math.max(1, parseInt(row.qty) || 1);
            const price = parseFloat(row.price) || 0;
            const isIssued = row._status === 'ISSUED';
            const isDeclined = row._status === 'DECLINED';
            const isDue = row._status === 'PENDING';
            const isDuePaid = isDue && row._duePaid;
            const amount = (isIssued || isDuePaid) ? (parseFloat(row.subtotal) || (price * qty)) : 0;

            const nameLine = isDeclined
              ? `<div style="text-decoration:line-through;color:#555;">${esc(row.name)}</div>`
              : isDue
              ? `<div class="bold">&#9888; ${esc(row.name)}</div>`
              : `<div>${esc(row.name)}</div>`;

            const statusLine = isIssued
              ? `@${price.toFixed(2)} [${esc(getTakenLabel())}]`
              : isDeclined
              ? `@${price.toFixed(2)} [NOT TAKEN]`
              : isDuePaid
              ? `@${price.toFixed(2)} [DUE • PAID]`
              : `@${price.toFixed(2)} [DUE]`;

            return `
              <tr>
                <td style="vertical-align:top;">${row.sl}.</td>
                <td>
                  ${nameLine}
                  <div style="font-size:${isNarrow ? '8.5px' : '9.5px'};color:#333;">${statusLine}</div>
                </td>
                <td style="text-align:center;vertical-align:top;">${qty}</td>
                <td style="text-align:right;vertical-align:top;">${isDuePaid ? amount.toFixed(2) : (isDue ? 'DUE' : amount.toFixed(2))}</td>
              </tr>
            `;
          }).join('');

      return `
        <!DOCTYPE html>
        <html>
          <head>
            <title>${esc(billNo)} - Receipt</title>
            <style>
              @page { size: ${paperWidth} auto; margin: 2mm; }
              * { box-sizing: border-box; }
              body {
                font-family: 'Courier New', Courier, monospace;
                width: ${isNarrow ? '54mm' : '74mm'};
                margin: 0 auto;
                padding: 4px;
                color: #000;
                font-size: ${isNarrow ? '10px' : '11.5px'};
                line-height: 1.3;
              }
              .center { text-align: center; }
              .bold { font-weight: bold; }
              .dash { border-top: 1px dashed #000; margin: 5px 0; }
              .kv { display: flex; justify-content: space-between; gap: 4px; }
              table { width: 100%; border-collapse: collapse; margin: 4px 0; }
              th, td { padding: 2px 1px; font-size: ${isNarrow ? '9.5px' : '11px'}; }
              th { border-top: 1px dashed #000; border-bottom: 1px dashed #000; text-align: left; }
            </style>
          </head>
          <body>
            <div class="center bold" style="font-size:${isNarrow ? '11px' : '13px'};">TAX INVOICE / BUNDLE BILL</div>
            <div class="center bold">${esc(shopInfo.shopName)}</div>
            ${shopInfo.address ? `<div class="center">${esc(shopInfo.address)}</div>` : ''}
            ${shopInfo.phone ? `<div class="center">PH: ${esc(shopInfo.phone)}</div>` : ''}
            ${shopInfo.gstNo ? `<div class="center">GST: ${esc(shopInfo.gstNo)}</div>` : ''}
            <div class="dash"></div>
            <div class="kv"><span>Bill: ${esc(billNo)}</span><span>${esc(billDate)}</span></div>
            <div>School: ${esc(student.school_name || '-')}</div>
            <div class="bold">Class: ${esc(classTitle)} (${esc(student.section || 'A')})</div>
            ${student.bundle_name ? `<div>Bundle: ${esc(student.bundle_name)}</div>` : ''}
            <div>Student: ${esc(student.student_name)}</div>
            <div>ID: ${esc(student.student_id)}</div>
            <table>
              <thead>
                <tr>
                  <th style="width:20px;">#</th>
                  <th>BOOK / STATUS</th>
                  <th style="width:22px;text-align:center;">Q</th>
                  <th style="width:52px;text-align:right;">AMT</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
            <div class="dash"></div>
            <div class="kv" style="font-size:${isNarrow ? '9px' : '10px'};">
              <span>${esc(getTakenLabel())}: ${issuedItems.length}</span>
              <span>DUE: ${dueItems.length}</span>
              <span>CUT: ${declinedItems.length}</span>
            </div>
            <div class="dash"></div>
            <div class="kv bold" style="font-size:${isNarrow ? '11px' : '13px'};">
              <span>GRAND TOTAL</span>
              <span>₹${grandTotal.toFixed(2)}</span>
            </div>
            ${concession > 0 ? `<div class="kv"><span>CONCESSION</span><span>-₹${concession.toFixed(2)}</span></div>` : ''}
            <div class="kv bold"><span>NET PAYABLE</span><span>₹${netPayable.toFixed(2)}</span></div>
            <div class="kv"><span>PAID</span><span>₹${paidAmount.toFixed(2)}</span></div>
            <div class="kv bold"><span>DUE BALANCE</span><span>₹${dueAmount.toFixed(2)}</span></div>
            <div class="dash"></div>
            <div class="center bold">PAYMENT: ${esc(paymentStatus)}</div>
            ${dueItems.length > 0 ? `<div style="font-size:${isNarrow ? '9px' : '10px'};margin-top:3px;"><strong>&#9888; DUE BOOKS:</strong> ${dueItems.map((it) => esc(it.name)).join(', ')}</div>` : ''}
            ${student.remarks ? `<div class="center">Note: ${esc(student.remarks)}</div>` : ''}
            <div class="center" style="margin-top:6px;">** Keep Bill For Due Books **</div>
          </body>
        </html>
      `;
    };

    const html = isThermal ? buildThermalHtml(reportSize) : buildA4Html();
    const winSize = isThermal ? 'width=420,height=760' : 'width=920,height=780';
    const printWin = window.open('', '_blank', winSize);
    if (!printWin) {
      window.print();
      return;
    }
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 220);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-h-[92vh] flex flex-col overflow-hidden ${
        isThermal ? 'max-w-xl' : 'max-w-4xl'
      }`}>
        {/* Top Controls Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">Student Bill &amp; Bundle Status</h3>
              <p className="text-[11px] text-slate-500">
                Shows all bundle books ({getTakenLabel()}, Due &amp; Not Taken) ({billNo})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Report Size Selector */}
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1">
              {REPORT_SIZES.map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => handleSelectSize(sz.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    reportSize === sz.id
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIsEditingShop((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold"
              title="Edit Header Shop Name, Address, Phone & GST"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Shop Header</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Editable Shop Header Panel */}
        {isEditingShop && (
          <form onSubmit={handleSaveShopInfo} className="px-5 py-3 bg-indigo-50/60 border-b border-indigo-200 grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <input
              type="text"
              value={shopInfo.shopName}
              onChange={(e) => setShopInfo({ ...shopInfo, shopName: e.target.value })}
              placeholder="Shop / Publisher Name"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold outline-none"
            />
            <input
              type="text"
              value={shopInfo.address}
              onChange={(e) => setShopInfo({ ...shopInfo, address: e.target.value })}
              placeholder="Shop Address (Optional)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none"
            />
            <input
              type="text"
              value={shopInfo.phone}
              onChange={(e) => setShopInfo({ ...shopInfo, phone: e.target.value })}
              placeholder="Phone No. (Optional)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none"
            />
            <div className="flex gap-1.5">
              <input
                type="text"
                value={shopInfo.gstNo}
                onChange={(e) => setShopInfo({ ...shopInfo, gstNo: e.target.value })}
                placeholder="GST No. (Optional)"
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white outline-none font-mono"
              />
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">
                Save
              </button>
            </div>
          </form>
        )}

        {/* Live Bill Preview Area */}
        <div className="p-5 overflow-y-auto flex-1 bg-slate-100/80 flex justify-center">
          {isThermal ? (
            /* Bijli-Bill / POS Thermal Roll Receipt Live Preview */
            <div className={`bg-white border border-slate-300 shadow-md p-4 font-mono text-slate-900 h-fit ${
              reportSize === '58mm' ? 'w-[250px] text-[10px]' : 'w-[330px] text-[11px]'
            }`}>
              <div className="text-center font-bold text-xs">TAX INVOICE / BUNDLE BILL</div>
              <div className="text-center font-extrabold uppercase mt-0.5">{shopInfo.shopName}</div>
              {shopInfo.address && <div className="text-center text-[10px]">{shopInfo.address}</div>}
              {shopInfo.phone && <div className="text-center text-[10px]">PH: {shopInfo.phone}</div>}
              {shopInfo.gstNo && <div className="text-center text-[10px]">GST: {shopInfo.gstNo}</div>}

              <div className="border-t border-dashed border-slate-500 my-2" />

              <div className="flex justify-between">
                <span>Bill: {billNo}</span>
                <span>{billDate}</span>
              </div>
              <div className="truncate">School: {student.school_name || '-'}</div>
              <div className="font-bold">{classTitle} (Sec {student.section || 'A'})</div>
              {student.bundle_name && <div className="truncate font-semibold">Bundle: {student.bundle_name}</div>}
              <div>Student: {student.student_name}</div>
              <div>ID: {student.student_id}</div>

              <div className="border-t border-dashed border-slate-500 my-2" />

              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-dashed border-slate-500">
                    <th className="py-1 w-6">#</th>
                    <th className="py-1">BOOK / STATUS</th>
                    <th className="py-1 text-center w-6">Q</th>
                    <th className="py-1 text-right w-14">AMT</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedRows.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="py-4 text-center text-slate-400">No bundle items</td>
                    </tr>
                  ) : (
                    orderedRows.map((row, idx) => {
                      if (row.isSubtotalRow) {
                        return (
                          <tr key={`sub-${idx}`} className="border-y border-dashed border-slate-500 font-bold bg-slate-50">
                            <td className="py-1" />
                            <td className="py-1">{row.label}</td>
                            <td className="py-1" />
                            <td className="py-1 text-right">{row.amount.toFixed(2)}</td>
                          </tr>
                        );
                      }
                      const qty = Math.max(1, parseInt(row.qty) || 1);
                      const price = parseFloat(row.price) || 0;
                      const isIssued = row._status === 'ISSUED';
                      const isDeclined = row._status === 'DECLINED';
                      const isDue = row._status === 'PENDING';
                      const isDuePaid = isDue && row._duePaid;
                      const amount = (isIssued || isDuePaid) ? (parseFloat(row.subtotal) || (price * qty)) : 0;

                      return (
                        <tr key={`t-${row.code || idx}-${idx}`} className={isDuePaid ? 'bg-emerald-50/70' : isDue ? 'bg-amber-50/70' : isDeclined ? 'bg-slate-50' : ''}>
                          <td className="py-1 align-top">{row.sl}.</td>
                          <td className="py-1 pr-1">
                            <div className={isDeclined ? 'line-through text-slate-400' : isDuePaid ? 'font-bold text-emerald-900' : isDue ? 'font-bold text-amber-900' : ''}>
                              {isDue ? `⚠ ${row.name}` : row.name}
                            </div>
                            <div className={`text-[9px] ${isDuePaid ? 'text-emerald-700 font-bold' : isDue ? 'text-amber-700 font-bold' : isDeclined ? 'text-slate-400' : 'text-slate-600'}`}>
                              @{price.toFixed(2)} [{isIssued ? getTakenLabel() : isDeclined ? 'NOT TAKEN' : (isDuePaid ? 'DUE • PAID' : 'DUE')}]
                            </div>
                          </td>
                          <td className="py-1 text-center align-top">{qty}</td>
                          <td className={`py-1 text-right align-top ${isDuePaid ? 'font-bold text-emerald-800' : isDue ? 'font-bold text-amber-800' : isDeclined ? 'text-slate-400' : ''}`}>
                            {isDuePaid ? amount.toFixed(2) : (isDue ? 'DUE' : amount.toFixed(2))}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>

              <div className="border-t border-dashed border-slate-500 my-2" />

              <div className="flex justify-between text-[10px] font-bold">
                <span className="text-emerald-700">{getTakenLabel()}: {issuedItems.length}</span>
                <span className="text-amber-700">DUE: {dueItems.length}</span>
                <span className="text-slate-500 line-through">CUT: {declinedItems.length}</span>
              </div>

              <div className="border-t border-dashed border-slate-500 my-2" />

              <div className="space-y-0.5">
                <div className="flex justify-between font-extrabold text-xs">
                  <span>GRAND TOTAL</span>
                  <span>₹{grandTotal.toFixed(2)}</span>
                </div>
                {concession > 0 && (
                  <div className="flex justify-between">
                    <span>CONCESSION</span>
                    <span>-₹{concession.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold">
                  <span>NET PAYABLE</span>
                  <span>₹{netPayable.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>PAID</span>
                  <span>₹{paidAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-extrabold">
                  <span>DUE BALANCE</span>
                  <span>₹{dueAmount.toFixed(2)}</span>
                </div>
              </div>

              <div className="border-t border-dashed border-slate-500 my-2" />
              <div className="text-center font-bold">PAYMENT: {paymentStatus}</div>
              {dueItems.length > 0 && (
                <div className="mt-1.5 pt-1 border-t border-dashed border-slate-400 text-[10px] text-amber-900">
                  <div className="font-bold">&#9888; DUE BOOKS:</div>
                  <div>{dueItems.map((it) => it.name).join(', ')}</div>
                </div>
              )}
              {student.remarks && <div className="text-center text-[10px] mt-0.5">Note: {student.remarks}</div>}
              <div className="text-center mt-2 text-[10px]">** Keep Bill For Due Books **</div>
            </div>
          ) : (
            /* A4 Standard Tax Invoice Sheet Live Preview */
            <div className="bg-white border border-slate-300 shadow-md p-6 w-full text-slate-900 text-xs h-fit">
              <div className="text-center font-bold text-xs tracking-wider mb-1">TAX INVOICE / BUNDLE RECORD</div>
              <div className="text-lg font-extrabold uppercase tracking-tight">{shopInfo.shopName}</div>
              {shopInfo.address && <div className="text-[11px] font-semibold text-slate-700">{shopInfo.address}</div>}
              <div className="flex flex-wrap justify-between gap-2 text-[11px] font-semibold text-slate-700 mt-1">
                <span>{shopInfo.phone ? `PHONE NO. ${shopInfo.phone}` : `BILL NO: ${billNo}`}</span>
                <span>{shopInfo.gstNo ? `GST: ${shopInfo.gstNo}` : `DATE: ${billDate}`}</span>
              </div>

              <div className="flex flex-wrap items-end justify-between gap-3 my-3">
                <div className="text-xl font-extrabold text-slate-900">{classTitle}</div>
                <div className="text-[11px] text-slate-700 sm:text-right space-y-0.5">
                  <div><strong>Student:</strong> {student.student_name} (<span className="font-mono">{student.student_id}</span>)</div>
                  <div><strong>School:</strong> {student.school_name || '-'} &bull; Sec {student.section || 'A'}</div>
                  {student.bundle_name && (
                    <div><strong>Bundle:</strong> {student.bundle_name} ({student.bundle_code})</div>
                  )}
                  <div><strong>Bill:</strong> {billNo} &bull; <strong>Date:</strong> {billDate}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse border border-slate-800 text-xs">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-12">SL.</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-left">PARTICULARS (ALL BUNDLE BOOKS)</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-24">STATUS</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-right w-20">Price</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-12">QTY</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-center w-14">GST</th>
                      <th className="border border-slate-800 py-1.5 px-2 text-right w-24">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedRows.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="border border-slate-800 py-6 text-center text-slate-400">
                          No books or items assigned in bundle yet.
                        </td>
                      </tr>
                    ) : (
                      orderedRows.map((row, idx) => {
                        if (row.isSubtotalRow) {
                          return (
                            <tr key={`a4-sub-${idx}`} className="bg-slate-50 font-bold">
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2 text-center">{row.label}</td>
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2" />
                              <td className="border border-slate-800 py-1 px-2 text-right font-mono">{row.amount.toFixed(2)}</td>
                            </tr>
                          );
                        }
                        const qty = Math.max(1, parseInt(row.qty) || 1);
                        const price = parseFloat(row.price) || 0;
                        const isIssued = row._status === 'ISSUED';
                        const isDeclined = row._status === 'DECLINED';
                        const isDue = row._status === 'PENDING';
                        const isDuePaid = isDue && row._duePaid;
                        const amount = (isIssued || isDuePaid) ? (parseFloat(row.subtotal) || (price * qty)) : 0;
                        const gst = row.gst_rate || row.gst || '';

                        return (
                          <tr
                            key={`a4-${row.code || idx}-${idx}`}
                            className={isDeclined ? 'bg-slate-50' : isDuePaid ? 'bg-emerald-50/50' : isDue ? 'bg-amber-50/60' : ''}
                          >
                            <td className="border border-slate-800 py-1 px-2 text-center">{row.sl}</td>
                            <td className={`border border-slate-800 py-1 px-2 ${
                              isDeclined ? 'line-through text-slate-400' : isDuePaid ? 'font-bold text-emerald-900' : isDue ? 'font-bold text-amber-900' : ''
                            }`}>
                              {isDue ? `⚠ ${row.name}` : row.name}
                            </td>
                            <td className="border border-slate-800 py-1 px-2 text-center">
                              {isIssued ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold">
                                  {getTakenLabel()}
                                </span>
                              ) : isDeclined ? (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-300 text-[10px] font-bold line-through">
                                  NOT TAKEN
                                </span>
                              ) : isDuePaid ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-400 text-[10px] font-extrabold">
                                  &#9888; DUE &bull; PAID
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-400 text-[10px] font-extrabold">
                                  &#9888; DUE
                                </span>
                              )}
                            </td>
                            <td className={`border border-slate-800 py-1 px-2 text-right font-mono ${isDeclined ? 'line-through text-slate-400' : ''}`}>
                              {price.toFixed(2)}
                            </td>
                            <td className="border border-slate-800 py-1 px-2 text-center">{qty}</td>
                            <td className="border border-slate-800 py-1 px-2 text-center">{gst}</td>
                            <td className={`border border-slate-800 py-1 px-2 text-right font-mono ${
                              isDuePaid ? 'font-bold text-emerald-800' : isDue ? 'font-bold text-amber-800' : isDeclined ? 'text-slate-400' : ''
                            }`}>
                              {isDuePaid ? `${amount.toFixed(2)} (PAID)` : isDue ? '0.00 (DUE)' : amount.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                    <tr className="font-extrabold text-sm bg-slate-50">
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2 text-center">Grand Total (Billed Books)</td>
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2" />
                      <td className="border border-slate-800 py-1.5 px-2 text-right font-mono">{grandTotal.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex flex-wrap justify-between items-start gap-4 text-xs">
                <div className="space-y-1 text-slate-600">
                  {student.father_name && <div><strong>Father:</strong> {student.father_name}</div>}
                  {student.remarks && <div><strong>Remarks:</strong> {student.remarks}</div>}
                  <div><strong>Payment Status:</strong> <span className="font-bold text-slate-900">{paymentStatus}</span></div>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                      {getTakenLabel()}: {issuedItems.length}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 font-bold">
                      &#9888; Due: {dueItems.length}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-300 font-bold line-through">
                      Not Taken: {declinedItems.length}
                    </span>
                  </div>
                </div>
                <div className="border border-slate-800 px-3 py-2 min-w-[230px] space-y-1 text-xs">
                  {concession > 0 && (
                    <div className="flex justify-between text-amber-800">
                      <span>Concession{student.concession_reason ? ` (${student.concession_reason})` : ''}:</span>
                      <span className="font-mono font-bold">-{concession.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold">
                    <span>Net Payable:</span>
                    <span className="font-mono">₹{netPayable.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Paid Amount:</span>
                    <span className="font-mono">₹{paidAmount.toFixed(2)}</span>
                  </div>
                  <div className={`flex justify-between font-extrabold ${dueAmount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                    <span>Due Balance:</span>
                    <span className="font-mono">₹{dueAmount.toFixed(2)}</span>
                  </div>
                </div>
              </div>

              {(dueItems.length > 0 || declinedItems.length > 0) && (
                <div className="mt-3 p-2.5 border border-dashed border-slate-400 rounded bg-slate-50 text-[11px] space-y-1">
                  {duePaidItems.length > 0 && (
                    <div className="text-emerald-900 font-semibold">
                      <strong>&#9888; Due Books (Money PAID — Only Book Delivery Pending):</strong>{' '}
                      {duePaidItems.map((it) => `${it.name} [DUE • PAID]`).join(', ')}
                    </div>
                  )}
                  {dueUnpaidItems.length > 0 && (
                    <div className="text-amber-900 font-semibold">
                      <strong>&#9888; Due Books (Unpaid — Collect ₹ &amp; Deliver Next Visit):</strong>{' '}
                      {dueUnpaidItems.map((it) => `${it.name} [DUE]`).join(', ')}
                    </div>
                  )}
                  {declinedItems.length > 0 && (
                    <div className="text-slate-600">
                      <strong>Not Taken (Skipped):</strong>{' '}
                      {declinedItems.map((it, idx) => (
                        <span key={idx} className="line-through mr-2">{it.name}</span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Active Report Size: <strong className="text-slate-800">{REPORT_SIZES.find((s) => s.id === reportSize)?.label}</strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Printer className="w-4 h-4" />
              <span>Print ({reportSize})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
